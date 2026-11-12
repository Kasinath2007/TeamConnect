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

const MEMBER_ID_PATTERN = /^TC[0-9]{3}$/
const ALLOWED_STATUSES = new Set(['pending', 'approved', 'rejected', 'suspended'])
const GITHUB_URL_PATTERN = /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/?([?#].*)?$/i
const LINKEDIN_URL_PATTERN = /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|pub|company)\/[A-Za-z0-9_%.-]+\/?([?#].*)?$/i

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    if (!token) {
      return jsonResponse({ error: 'Authentication required.' }, 401)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = getEnvKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
    const anonKey = getEnvKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: 'Server configuration error.' }, 500)
    }

    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: callerData, error: callerError } = await anonClient.auth.getUser(token)
    if (callerError || !callerData?.user) {
      return jsonResponse({ error: 'Invalid or expired session.' }, 401)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: callerRole } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', callerData.user.id)
      .maybeSingle()

    if (callerRole?.role !== 'admin') {
      return jsonResponse({ error: 'Administrator privileges required.' }, 403)
    }

    const { data: actorProfile } = await adminClient
      .from('profiles')
      .select('member_id, full_name, display_name')
      .eq('id', callerData.user.id)
      .maybeSingle()

    const actorMemberId = actorProfile?.member_id ?? ''
    const actorName =
      actorProfile?.full_name || actorProfile?.display_name || actorMemberId || 'Administrator'

    const body = (await req.json()) as Record<string, unknown>
    const action = typeof body.action === 'string' ? body.action : ''

    if (action === 'list_emails') {
      const { data: usersData, error: listError } = await adminClient.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      })
      if (listError) {
        return jsonResponse({ error: listError.message }, 500)
      }
      const emails: Record<string, string> = {}
      for (const u of usersData.users) {
        if (u.email) {
          emails[u.id] = u.email
        }
      }
      return jsonResponse({ emails })
    }

    if (action === 'create_member') {
      const memberId = typeof body.memberId === 'string' ? body.memberId.trim().toUpperCase() : ''
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const password = typeof body.password === 'string' ? body.password : ''
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
      const department = typeof body.department === 'string' ? body.department.trim() : ''
      const jobTitle = typeof body.jobTitle === 'string' ? body.jobTitle.trim() : ''
      const bio = typeof body.bio === 'string' ? body.bio.trim() : ''
      const responsibilities =
        typeof body.responsibilities === 'string' ? body.responsibilities.trim() : ''
      const githubUrl = typeof body.githubUrl === 'string' ? body.githubUrl.trim() : ''
      const linkedinUrl = typeof body.linkedinUrl === 'string' ? body.linkedinUrl.trim() : ''
      const approvalStatus = 'approved'

      const skills = Array.isArray(body.skills)
        ? body.skills
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
        : []

      const teamIds = Array.isArray(body.teamIds)
        ? body.teamIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : []
      const roleIds = Array.isArray(body.roleIds)
        ? body.roleIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : []
      const projectIds = Array.isArray(body.projectIds)
        ? body.projectIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
        : []

      if (!MEMBER_ID_PATTERN.test(memberId)) {
        return jsonResponse(
          { error: 'Member ID must be TC followed by exactly three digits (for example, TC001).' },
          400,
        )
      }

      // Check workspace capacity (maximum 20 approved members)
      const { count: approvedCount, error: capCheckErr } = await adminClient
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .eq('approval_status', 'approved')

      if (capCheckErr) {
        return jsonResponse({ error: 'Unable to verify workspace capacity.' }, 500)
      }

      if ((approvedCount ?? 0) >= 20) {
        return jsonResponse(
          { error: 'Workspace has reached its maximum capacity of 20 approved members.' },
          400,
        )
      }
      if (!isValidEmail(email)) {
        return jsonResponse({ error: 'Valid email address is required.' }, 400)
      }
      if (password.length < 6) {
        return jsonResponse({ error: 'Password must be at least 6 characters.' }, 400)
      }
      if (fullName.length < 2) {
        return jsonResponse({ error: 'Full name must be at least 2 characters.' }, 400)
      }
      if (githubUrl && !GITHUB_URL_PATTERN.test(githubUrl)) {
        return jsonResponse({ error: 'Invalid GitHub profile URL.' }, 400)
      }
      if (linkedinUrl && !LINKEDIN_URL_PATTERN.test(linkedinUrl)) {
        return jsonResponse({ error: 'Invalid LinkedIn profile URL.' }, 400)
      }
      if (teamIds.length > 1) {
        return jsonResponse(
          { error: 'A member can only be assigned to one team at a time.' },
          400,
        )
      }

      for (const tid of teamIds) {
        const { data: teamRow } = await adminClient
          .from('teams')
          .select('name, max_members')
          .eq('id', tid)
          .maybeSingle()
        const { count: currentCount } = await adminClient
          .from('team_members')
          .select('*', { count: 'exact', head: true })
          .eq('team_id', tid)
        const cap = typeof teamRow?.max_members === 'number' ? teamRow.max_members : 5
        if ((currentCount ?? 0) >= cap) {
          return jsonResponse(
            {
              error: `Team "${teamRow?.name ?? tid}" is full (${currentCount}/${cap} members).`,
            },
            409,
          )
        }
      }

      const { data: existingId } = await adminClient
        .from('profiles')
        .select('id')
        .ilike('member_id', memberId)
        .maybeSingle()

      if (existingId) {
        return jsonResponse({ error: `Member ID "${memberId}" already exists.` }, 409)
      }

      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          member_id: memberId,
          full_name: fullName,
          department,
          job_title: jobTitle,
          skills,
          bio,
        },
      })

      if (createError || !created.user) {
        return jsonResponse({ error: createError?.message ?? 'Unable to create member.' }, 400)
      }

      const newUserId = created.user.id

      const { error: updateProfileErr } = await adminClient
        .from('profiles')
        .update({
          display_name: displayName || null,
          responsibilities: responsibilities || null,
          github_url: githubUrl || null,
          linkedin_url: linkedinUrl || null,
          approval_status: approvalStatus,
          updated_at: new Date().toISOString(),
        })
        .eq('id', newUserId)

      if (updateProfileErr) {
        return jsonResponse({ error: updateProfileErr.message }, 500)
      }

      if (teamIds.length > 0) {
        const { error: teamInsertErr } = await adminClient.from('team_members').insert(
          teamIds.map((teamId) => ({ team_id: teamId, user_id: newUserId })),
        )
        if (teamInsertErr) {
          return jsonResponse({ error: teamInsertErr.message }, 409)
        }
      }

      if (roleIds.length > 0) {
        await adminClient.from('member_roles').insert(
          roleIds.map((roleId) => ({ user_id: newUserId, role_id: roleId })),
        )
      }

      if (projectIds.length > 0) {
        await adminClient.from('project_members').insert(
          projectIds.map((projectId) => ({ project_id: projectId, user_id: newUserId })),
        )
      }

      await adminClient.from('activity_logs').insert({
        user_id: callerData.user.id,
        category: 'member',
        actor_member_id: actorMemberId,
        actor_name: actorName,
        actor_role: 'admin',
        action: 'Member created',
        target_type: 'member',
        target_id: newUserId,
        target_label: `${fullName} (${memberId})`,
        status: 'success',
        details: {
          summary: `Created member account ${fullName} (${memberId}) with automatic approved status.`,
          target_user_id: newUserId,
          member_id: memberId,
        },
      })

      return jsonResponse({ userId: newUserId, memberId }, 201)
    }

    if (action === 'update_member') {
      const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : ''
      const memberId = typeof body.memberId === 'string' ? body.memberId.trim().toUpperCase() : ''
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : ''
      const displayName = typeof body.displayName === 'string' ? body.displayName.trim() : ''
      const department = typeof body.department === 'string' ? body.department.trim() : ''
      const jobTitle = typeof body.jobTitle === 'string' ? body.jobTitle.trim() : ''
      const bio = typeof body.bio === 'string' ? body.bio.trim() : ''
      const responsibilities =
        typeof body.responsibilities === 'string' ? body.responsibilities.trim() : ''
      const githubUrl =
        typeof body.githubUrl === 'string' ? body.githubUrl.trim() : undefined
      const linkedinUrl =
        typeof body.linkedinUrl === 'string' ? body.linkedinUrl.trim() : undefined

      const skills = Array.isArray(body.skills)
        ? body.skills
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
        : undefined

      const { data: currentProfile } = await adminClient
        .from('profiles')
        .select('member_id, full_name, display_name, department, job_title, bio, responsibilities, skills, approval_status')
        .eq('id', targetUserId)
        .maybeSingle()

      if (!targetUserId) {
        return jsonResponse({ error: 'Target user ID is required.' }, 400)
      }
      if (memberId !== (currentProfile?.member_id ?? '') && !MEMBER_ID_PATTERN.test(memberId)) {
        return jsonResponse(
          { error: 'Member ID must be TC followed by exactly three digits (for example, TC001).' },
          400,
        )
      }
      if (fullName.length < 2) {
        return jsonResponse({ error: 'Full name must be at least 2 characters.' }, 400)
      }
      if (githubUrl && !GITHUB_URL_PATTERN.test(githubUrl)) {
        return jsonResponse({ error: 'Invalid GitHub profile URL.' }, 400)
      }
      if (linkedinUrl && !LINKEDIN_URL_PATTERN.test(linkedinUrl)) {
        return jsonResponse({ error: 'Invalid LinkedIn profile URL.' }, 400)
      }

      const { data: conflict } = await adminClient
        .from('profiles')
        .select('id')
        .ilike('member_id', memberId)
        .neq('id', targetUserId)
        .maybeSingle()

      if (conflict) {
        return jsonResponse({ error: `Member ID "${memberId}" is already in use.` }, 409)
      }

      const changes: string[] = []
      let targetCurrentEmail = ''

      if (email) {
        if (!isValidEmail(email)) {
          return jsonResponse({ error: 'Valid email address is required.' }, 400)
        }
        const { data: existingAuthUser } = await adminClient.auth.admin.getUserById(targetUserId)
        targetCurrentEmail = (existingAuthUser?.user?.email ?? '').trim().toLowerCase()
        if (targetCurrentEmail !== email) {
          const { error: authUpdateErr } = await adminClient.auth.admin.updateUserById(
            targetUserId,
            { email },
          )
          if (authUpdateErr) {
            return jsonResponse({ error: authUpdateErr.message }, 400)
          }
          changes.push('Email address updated.')
        }
      }

      if (currentProfile) {
        if ((currentProfile.member_id ?? '') !== memberId) {
          changes.push(`Member ID changed from ${currentProfile.member_id || 'None'} to ${memberId}.`)
        }
        if ((currentProfile.full_name ?? '') !== fullName) {
          changes.push(`Full name changed from ${currentProfile.full_name || 'Empty'} to ${fullName}.`)
        }
        if ((currentProfile.display_name ?? '') !== displayName) {
          changes.push(
            `Display name changed from ${currentProfile.display_name || 'None'} to ${displayName || 'None'}.`,
          )
        }
        if ((currentProfile.department ?? '') !== department) {
          changes.push(
            `Department changed from ${currentProfile.department || 'Unassigned'} to ${department || 'Unassigned'}.`,
          )
        }
        if ((currentProfile.job_title ?? '') !== jobTitle) {
          changes.push(
            `Job title changed from ${currentProfile.job_title || 'None'} to ${jobTitle || 'None'}.`,
          )
        }
        if ((currentProfile.responsibilities ?? '') !== responsibilities) {
          changes.push('Responsibilities updated.')
        }
        if ((currentProfile.bio ?? '') !== bio) {
          changes.push('Biography updated.')
        }
        const prevSkills = Array.isArray(currentProfile.skills) ? currentProfile.skills.join(',') : ''
        if (skills !== undefined && prevSkills !== skills.join(',')) {
          changes.push('Skills updated.')
        }
      }

      // Preserve existing approval_status: status changes are only allowed via explicit approval/suspension actions
      const profileUpdate: Record<string, unknown> = {
        member_id: memberId,
        full_name: fullName,
        display_name: displayName || null,
        department: department || null,
        job_title: jobTitle || null,
        bio: bio || null,
        responsibilities: responsibilities || null,
        updated_at: new Date().toISOString(),
      }
      if (skills !== undefined) {
        profileUpdate.skills = skills
      }
      if (githubUrl !== undefined) {
        profileUpdate.github_url = githubUrl || null
      }
      if (linkedinUrl !== undefined) {
        profileUpdate.linkedin_url = linkedinUrl || null
      }

      const { error: profileErr } = await adminClient
        .from('profiles')
        .update(profileUpdate)
        .eq('id', targetUserId)

      if (profileErr) {
        return jsonResponse({ error: profileErr.message }, 400)
      }

      if (Array.isArray(body.roleIds)) {
        const roleIds = body.roleIds.filter(
          (id): id is string => typeof id === 'string' && id.length > 0,
        )
        const { data: prevRoles } = await adminClient
          .from('member_roles')
          .select('role_id')
          .eq('user_id', targetUserId)
        const prevRoleSet = (prevRoles ?? []).map((r) => r.role_id).sort().join(',')
        const nextRoleSet = [...roleIds].sort().join(',')
        if (prevRoleSet !== nextRoleSet) {
          await adminClient.from('member_roles').delete().eq('user_id', targetUserId)
          if (roleIds.length > 0) {
            await adminClient
              .from('member_roles')
              .insert(roleIds.map((roleId) => ({ user_id: targetUserId, role_id: roleId })))
          }
          changes.push('Organizational roles updated.')
        }
      }

      if (Array.isArray(body.teamIds)) {
        const teamIds = Array.from(
          new Set(
            body.teamIds.filter(
              (id): id is string => typeof id === 'string' && id.length > 0,
            ),
          ),
        )
        if (teamIds.length > 1) {
          return jsonResponse(
            { error: 'A member can only be assigned to one team at a time.' },
            400,
          )
        }
        const { data: currentMemberships } = await adminClient
          .from('team_members')
          .select('team_id')
          .eq('user_id', targetUserId)
        const currentTeamIds = (currentMemberships ?? []).map((m) => m.team_id)
        const teamsToAdd = teamIds.filter((tid) => !currentTeamIds.includes(tid))
        const teamsToRemove = currentTeamIds.filter((tid) => !teamIds.includes(tid))

        for (const tid of teamsToAdd) {
          const { data: teamRow } = await adminClient
            .from('teams')
            .select('name, max_members')
            .eq('id', tid)
            .maybeSingle()
          const { count: currentCount } = await adminClient
            .from('team_members')
            .select('*', { count: 'exact', head: true })
            .eq('team_id', tid)
          const cap = Math.min(typeof teamRow?.max_members === 'number' ? teamRow.max_members : 5, 5)
          if ((currentCount ?? 0) >= cap) {
            return jsonResponse(
              {
                error: `Team "${teamRow?.name ?? tid}" is full (${currentCount}/${cap} members).`,
              },
              409,
            )
          }
        }

        // Clear leader assignment on teams being removed so trigger stays valid
        const { data: ledTeams } = await adminClient
          .from('teams')
          .select('id')
          .eq('leader_id', targetUserId)
        for (const t of ledTeams ?? []) {
          if (!teamIds.includes(t.id)) {
            await adminClient.from('teams').update({ leader_id: null }).eq('id', t.id)
          }
        }

        if (teamsToRemove.length > 0) {
          await adminClient
            .from('team_members')
            .delete()
            .eq('user_id', targetUserId)
            .in('team_id', teamsToRemove)
        }
        if (teamsToAdd.length > 0) {
          const { error: teamInsertErr } = await adminClient
            .from('team_members')
            .insert(teamsToAdd.map((teamId) => ({ team_id: teamId, user_id: targetUserId })))
          if (teamInsertErr) {
            return jsonResponse({ error: teamInsertErr.message }, 409)
          }
        }
        if (teamsToAdd.length > 0 || teamsToRemove.length > 0) {
          changes.push('Team assignment updated.')
        }
      }

      if (Array.isArray(body.projectIds)) {
        const projectIds = body.projectIds.filter(
          (id): id is string => typeof id === 'string' && id.length > 0,
        )
        const { data: prevProjs } = await adminClient
          .from('project_members')
          .select('project_id')
          .eq('user_id', targetUserId)
        const prevProjSet = (prevProjs ?? []).map((p) => p.project_id).sort().join(',')
        const nextProjSet = [...projectIds].sort().join(',')
        if (prevProjSet !== nextProjSet) {
          await adminClient.from('project_members').delete().eq('user_id', targetUserId)
          if (projectIds.length > 0) {
            await adminClient.from('project_members').insert(
              projectIds.map((projectId) => ({ project_id: projectId, user_id: targetUserId })),
            )
          }
          changes.push('Project assignments updated.')
        }
      }

      await adminClient.from('activity_logs').insert({
        user_id: callerData.user.id,
        category: 'member',
        actor_member_id: actorMemberId,
        actor_name: actorName,
        actor_role: 'admin',
        action: 'Member edited',
        target_type: 'member',
        target_id: targetUserId,
        target_label: `${fullName} (${memberId})`,
        status: 'success',
        details: {
          summary:
            changes.length > 0
              ? changes.join(' ')
              : `Saved member details for ${fullName} (${memberId}).`,
          changes,
          target_user_id: targetUserId,
          member_id: memberId,
        },
      })

      return jsonResponse({ updated: true, memberId })
    }

    if (action === 'delete_member') {
      const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : ''
      if (!targetUserId) {
        return jsonResponse({ error: 'Target user ID is required.' }, 400)
      }
      if (targetUserId === callerData.user.id) {
        return jsonResponse({ error: 'You cannot delete your own administrator account.' }, 400)
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('member_id, full_name, avatar_url')
        .eq('id', targetUserId)
        .maybeSingle()

      const { data: targetRole } = await adminClient
        .from('user_roles')
        .select('role')
        .eq('user_id', targetUserId)
        .maybeSingle()

      if (targetRole?.role === 'admin') {
        const { count } = await adminClient
          .from('user_roles')
          .select('*', { count: 'exact', head: true })
          .eq('role', 'admin')
        if ((count ?? 0) <= 1) {
          return jsonResponse({ error: 'Cannot delete the last remaining administrator.' }, 400)
        }
      }

      // 1. Clear leadership assignments cleanly before removing memberships
      await adminClient.from('teams').update({ leader_id: null }).eq('leader_id', targetUserId)
      await adminClient.from('projects').update({ leader_id: null }).eq('leader_id', targetUserId)

      // 2. Remove dependent memberships, roles, private details, group messages
      await adminClient.from('team_members').delete().eq('user_id', targetUserId)
      await adminClient.from('project_members').delete().eq('user_id', targetUserId)
      await adminClient.from('member_roles').delete().eq('user_id', targetUserId)
      await adminClient.from('private_details').delete().eq('user_id', targetUserId)
      await adminClient.from('group_messages').delete().eq('sender_id', targetUserId)

      // 3. Remove avatar file if stored in member_avatars
      if (targetProfile?.avatar_url && !targetProfile.avatar_url.startsWith('http')) {
        await adminClient.storage.from('member_avatars').remove([targetProfile.avatar_url])
      }

      // 4. Delete profile, user_roles, and Auth user
      await adminClient.from('profiles').delete().eq('id', targetUserId)
      await adminClient.from('user_roles').delete().eq('user_id', targetUserId)

      const { error: deleteAuthErr } = await adminClient.auth.admin.deleteUser(targetUserId)
      if (deleteAuthErr) {
        return jsonResponse({ error: deleteAuthErr.message }, 500)
      }

      const label = targetProfile?.full_name || targetProfile?.member_id || targetUserId
      const targetLabel = targetProfile?.member_id
        ? `${label} (${targetProfile.member_id})`
        : label
      await adminClient.from('activity_logs').insert({
        user_id: callerData.user.id,
        category: 'member',
        actor_member_id: actorMemberId,
        actor_name: actorName,
        actor_role: 'admin',
        action: 'Member deleted',
        target_type: 'member',
        target_id: targetUserId,
        target_label: targetLabel,
        status: 'success',
        details: {
          summary: `Deleted member account "${targetLabel}".`,
          deleted_user_id: targetUserId,
          member_id: targetProfile?.member_id ?? null,
        },
      })

      return jsonResponse({ deleted: true })
    }

    if (action === 'reset_member_password') {
      const targetUserId = typeof body.targetUserId === 'string' ? body.targetUserId.trim() : ''
      const mode = body.mode === 'recovery_email' ? 'recovery_email' : body.mode === 'temporary_password' ? 'temporary_password' : ''

      if (!targetUserId) {
        return jsonResponse({ error: 'Target member ID is required.' }, 400)
      }
      if (!mode) {
        return jsonResponse({ error: 'Password reset mode must be temporary_password or recovery_email.' }, 400)
      }
      if (targetUserId === callerData.user.id) {
        return jsonResponse({ error: 'Administrators cannot reset their own account through Member Password Management.' }, 400)
      }

      const { data: targetProfile } = await adminClient
        .from('profiles')
        .select('id, member_id, full_name, display_name')
        .eq('id', targetUserId)
        .maybeSingle()

      const { data: targetRole } = await adminClient
        .from('user_roles')
        .select('role')
        .eq('user_id', targetUserId)
        .maybeSingle()

      const { data: targetAuthData, error: targetAuthErr } =
        await adminClient.auth.admin.getUserById(targetUserId)

      if (targetAuthErr || !targetAuthData?.user || !targetProfile) {
        return jsonResponse({ error: 'Target member account was not found.' }, 404)
      }

      if (targetRole?.role === 'admin') {
        return jsonResponse(
          { error: 'Cannot reset an administrator account password through Member Password Management.' },
          403,
        )
      }

      const targetMemberId = targetProfile.member_id ?? ''
      const targetName =
        targetProfile.full_name || targetProfile.display_name || targetMemberId || 'Member'
      const targetLabel = targetMemberId ? `${targetName} (${targetMemberId})` : targetName

      if (mode === 'temporary_password') {
        const temporaryPassword =
          typeof body.temporaryPassword === 'string' ? body.temporaryPassword : ''
        const requireChangeOnNextLogin = body.requireChangeOnNextLogin !== false

        if (
          temporaryPassword.length < 8 ||
          temporaryPassword.length > 128 ||
          !/[A-Z]/.test(temporaryPassword) ||
          !/[a-z]/.test(temporaryPassword) ||
          !/[0-9]/.test(temporaryPassword)
        ) {
          return jsonResponse(
            {
              error:
                'Temporary password must be 8-128 characters and include uppercase, lowercase, and numeric characters.',
            },
            400,
          )
        }

        const { error: pwErr } = await adminClient.auth.admin.updateUserById(targetUserId, {
          password: temporaryPassword,
        })
        if (pwErr) {
          return jsonResponse({ error: pwErr.message }, 500)
        }

        const nowIso = new Date().toISOString()
        const { error: flagErr } = await adminClient
          .from('profiles')
          .update({
            must_change_password: requireChangeOnNextLogin,
            password_reset_required_at: requireChangeOnNextLogin ? nowIso : null,
            updated_at: nowIso,
          })
          .eq('id', targetUserId)

        if (flagErr) {
          return jsonResponse({ error: flagErr.message }, 500)
        }

        await adminClient.from('activity_logs').insert({
          user_id: callerData.user.id,
          category: 'security',
          actor_member_id: actorMemberId,
          actor_name: actorName,
          actor_role: 'admin',
          action: 'Member temporary password set',
          target_type: 'member',
          target_id: targetUserId,
          target_label: targetLabel,
          status: 'success',
          details: {
            summary: requireChangeOnNextLogin
              ? `Temporary password assigned for ${targetLabel}; member must change password on next login.`
              : `Temporary password assigned for ${targetLabel}.`,
            target_user_id: targetUserId,
            member_id: targetMemberId || null,
            require_change_on_next_login: requireChangeOnNextLogin,
          },
        })

        return jsonResponse({
          reset: true,
          mode: 'temporary_password',
          requireChangeOnNextLogin,
          targetMemberId,
          targetName,
        })
      }

      // recovery_email mode
      const targetEmail = targetAuthData.user.email ?? ''
      if (!isValidEmail(targetEmail)) {
        return jsonResponse(
          { error: 'Target member does not have a valid email address for password recovery links.' },
          400,
        )
      }

      const rawRedirect = typeof body.redirectTo === 'string' ? body.redirectTo.trim() : ''
      const safeRedirectTo = /^https?:\/\/.+/i.test(rawRedirect) ? rawRedirect : undefined

      const { error: emailResetErr } = await anonClient.auth.resetPasswordForEmail(
        targetEmail,
        safeRedirectTo ? { redirectTo: safeRedirectTo } : undefined,
      )

      if (emailResetErr) {
        return jsonResponse({ error: emailResetErr.message }, 500)
      }

      await adminClient.from('activity_logs').insert({
        user_id: callerData.user.id,
        category: 'security',
        actor_member_id: actorMemberId,
        actor_name: actorName,
        actor_role: 'admin',
        action: 'Member password reset link sent',
        target_type: 'member',
        target_id: targetUserId,
        target_label: targetLabel,
        status: 'success',
        details: {
          summary: `Password reset email link sent to ${targetLabel}.`,
          target_user_id: targetUserId,
          member_id: targetMemberId || null,
        },
      })

      return jsonResponse({
        reset: true,
        mode: 'recovery_email',
        targetMemberId,
        targetName,
      })
    }

    return jsonResponse({ error: 'Unsupported action.' }, 400)
  } catch {
    return jsonResponse({ error: 'Unable to process administrator request.' }, 400)
  }
})
