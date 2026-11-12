import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function getEnvKey(primary: string, jsonMapKey: string): string {
  const direct = Deno.env.get(primary)
  if (direct) return direct
  const rawMap = Deno.env.get(jsonMapKey)
  if (rawMap) {
    try {
      const parsed = JSON.parse(rawMap) as Record<string, string>
      if (parsed.default) return parsed.default
    } catch {
      // Ignore malformed JSON map
    }
  }
  return ''
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function normalizeMemberId(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase() : ''
}

const MEMBER_ID_PATTERN = /^TC[0-9]{3}$/
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GITHUB_URL_PATTERN = /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/?([?#].*)?$/i
const LINKEDIN_URL_PATTERN = /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|pub|company)\/[A-Za-z0-9_%.-]+\/?([?#].*)?$/i

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const body = (await req.json()) as {
      memberId?: unknown
      fullName?: unknown
      email?: unknown
      password?: unknown
      department?: unknown
      jobTitle?: unknown
      skills?: unknown
      bio?: unknown
      teamId?: unknown
      githubUrl?: unknown
      linkedinUrl?: unknown
    }

    const memberId = normalizeMemberId(body.memberId)
    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''
    const department = typeof body.department === 'string' ? body.department.trim() : ''
    const jobTitle = typeof body.jobTitle === 'string' ? body.jobTitle.trim() : ''
    const bio = typeof body.bio === 'string' ? body.bio.trim() : ''
    const teamId = typeof body.teamId === 'string' ? body.teamId.trim() : ''
    const githubUrl = typeof body.githubUrl === 'string' ? body.githubUrl.trim() : ''
    const linkedinUrl = typeof body.linkedinUrl === 'string' ? body.linkedinUrl.trim() : ''
    const skills = Array.isArray(body.skills)
      ? body.skills
          .filter((item): item is string => typeof item === 'string')
          .map((item) => item.trim())
          .filter((item) => item.length > 0)
          .slice(0, 30)
      : []

    if (!MEMBER_ID_PATTERN.test(memberId)) {
      return jsonResponse(
        {
          error:
            'Member ID must be TC followed by exactly three digits (for example, TC001).',
        },
        400,
      )
    }
    if (teamId && !UUID_PATTERN.test(teamId)) {
      return jsonResponse({ error: 'Selected team identifier is invalid.' }, 400)
    }
    if (fullName.length < 2) {
      return jsonResponse({ error: 'Full name must be at least 2 characters.' }, 400)
    }
    if (!isValidEmail(email)) {
      return jsonResponse({ error: 'Please provide a valid email address.' }, 400)
    }
    if (password.length < 6) {
      return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400)
    }
    if (!department || !jobTitle) {
      return jsonResponse({ error: 'Department and job title are required.' }, 400)
    }
    if (!GITHUB_URL_PATTERN.test(githubUrl)) {
      return jsonResponse(
        { error: 'Please provide a valid GitHub profile URL (for example, https://github.com/username).' },
        400,
      )
    }
    if (!LINKEDIN_URL_PATTERN.test(linkedinUrl)) {
      return jsonResponse(
        { error: 'Please provide a valid LinkedIn profile URL (for example, https://www.linkedin.com/in/username).' },
        400,
      )
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = getEnvKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
    const anonKey = getEnvKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: 'Registration service is not configured.' }, 500)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // Check total workspace capacity (maximum 20 approved members)
    const { count: approvedCount, error: capacityErr } = await adminClient
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('approval_status', 'approved')

    if (capacityErr) {
      return jsonResponse({ error: 'Unable to verify workspace capacity.' }, 500)
    }

    if ((approvedCount ?? 0) >= 20) {
      return jsonResponse(
        {
          error:
            'Workspace has reached its maximum capacity of 20 approved members. New registrations are temporarily closed.',
        },
        403,
      )
    }

    // Check Member ID uniqueness before creating Auth user
    const { data: existingMember, error: lookupError } = await adminClient
      .from('profiles')
      .select('id')
      .ilike('member_id', memberId)
      .maybeSingle()

    if (lookupError) {
      return jsonResponse({ error: 'Unable to validate Member ID availability.' }, 500)
    }
    if (existingMember) {
      return jsonResponse(
        { error: `Member ID "${memberId}" is already taken. Please choose a different ID.` },
        409,
      )
    }

    // Pre-check selected team capacity before creating Auth user (max 5 members per team)
    if (teamId) {
      const { data: teamRow, error: teamLookupErr } = await adminClient
        .from('teams')
        .select('id, name, max_members, is_active')
        .eq('id', teamId)
        .maybeSingle()

      if (teamLookupErr || !teamRow || !teamRow.is_active) {
        return jsonResponse({ error: 'Selected team is not available.' }, 400)
      }

      const { count: currentMembersCount, error: countErr } = await adminClient
        .from('team_members')
        .select('*', { count: 'exact', head: true })
        .eq('team_id', teamId)

      if (countErr) {
        return jsonResponse({ error: 'Unable to verify team capacity.' }, 500)
      }

      const maxAllowed = Math.min(typeof teamRow.max_members === 'number' ? teamRow.max_members : 5, 5)
      if ((currentMembersCount ?? 0) >= maxAllowed) {
        return jsonResponse(
          {
            error: `Team "${teamRow.name}" is full (${currentMembersCount}/${maxAllowed} members). Maximum 5 members allowed per team. Please choose another team.`,
          },
          409,
        )
      }
    }

    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: signUpData, error: signUpError } = await anonClient.auth.signUp({
      email,
      password,
      options: {
        data: {
          member_id: memberId,
          full_name: fullName,
          department,
          job_title: jobTitle,
          skills,
          bio,
        },
      },
    })

    if (signUpError) {
      const msg = signUpError.message || 'Unable to register account.'
      if (/duplicate|unique|already/i.test(msg)) {
        return jsonResponse(
          { error: 'That Member ID or email address is already registered.' },
          409,
        )
      }
      return jsonResponse({ error: msg }, 400)
    }

    const createdUser = signUpData.user
    if (!createdUser || (createdUser.identities && createdUser.identities.length === 0)) {
      return jsonResponse({ error: 'An account with this email address already exists.' }, 409)
    }

    await adminClient
      .from('profiles')
      .update({
        github_url: githubUrl,
        linkedin_url: linkedinUrl,
      })
      .eq('id', createdUser.id)

    let teamJoined = false
    let teamError: string | null = null
    if (teamId) {
      const { error: joinErr } = await adminClient.rpc('signup_assign_member_to_team', {
        p_team_id: teamId,
        p_user_id: createdUser.id,
      })
      if (joinErr) {
        teamError = joinErr.message || 'Selected team reached full capacity. You can select another team from your Member Dashboard.'
      } else {
        teamJoined = true
      }
    }

    await adminClient.from('activity_logs').insert({
      user_id: createdUser.id,
      category: 'member',
      actor_member_id: memberId,
      actor_name: fullName,
      actor_role: 'member',
      action: 'Member registered',
      target_type: 'member',
      target_id: createdUser.id,
      target_label: `${fullName} (${memberId})`,
      status: 'success',
      details: {
        summary: teamJoined
          ? 'New member registered (automatically approved) and joined selected team.'
          : 'New member registered and automatically approved.',
        member_id: memberId,
        team_joined: teamJoined,
      },
    })

    return jsonResponse(
      {
        memberId,
        emailConfirmationRequired: !signUpData.session,
        teamJoined,
        teamError,
      },
      201,
    )
  } catch {
    return jsonResponse({ error: 'Unable to process registration request.' }, 400)
  }
})
