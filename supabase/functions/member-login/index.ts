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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const body = (await req.json()) as { memberId?: unknown; password?: unknown }
    const memberId = typeof body.memberId === 'string' ? body.memberId.trim().toUpperCase() : ''
    const password = typeof body.password === 'string' ? body.password : ''

    if (!memberId || !password) {
      return jsonResponse({ error: 'Member ID and password are required.' }, 400)
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = getEnvKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')
    const anonKey = getEnvKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')

    if (!supabaseUrl || !serviceRoleKey || !anonKey) {
      return jsonResponse({ error: 'Authentication service is not configured.' }, 500)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: profile, error: profileError } = await adminClient
      .from('profiles')
      .select('id, approval_status, member_id, full_name, display_name')
      .eq('member_id', memberId)
      .maybeSingle()

    if (profileError || !profile) {
      return jsonResponse({ error: 'Invalid Member ID or password.' }, 401)
    }

    const { data: authUserData, error: authUserError } =
      await adminClient.auth.admin.getUserById(profile.id)

    const email = authUserData?.user?.email
    if (authUserError || !email) {
      return jsonResponse({ error: 'Invalid Member ID or password.' }, 401)
    }

    const anonClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: signInData, error: signInError } = await anonClient.auth.signInWithPassword({
      email,
      password,
    })

    if (signInError || !signInData.session) {
      if (signInError?.message && /email not confirmed/i.test(signInError.message)) {
        return jsonResponse(
          { error: 'Please confirm your email address before signing in.' },
          403,
        )
      }
      return jsonResponse({ error: 'Invalid Member ID or password.' }, 401)
    }

    const { data: roleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', profile.id)
      .maybeSingle()

    if (roleRow?.role !== 'member') {
      return jsonResponse(
        { error: 'Administrator accounts must sign in using the Admin Login tab.' },
        403,
      )
    }

    await adminClient.from('login_history').insert({
      user_id: profile.id,
      member_id: profile.member_id ?? memberId,
      full_name: profile.full_name || profile.display_name || profile.member_id || memberId,
      account_role: 'member',
      login_method: 'member_id',
      login_result: 'success',
    })

    return jsonResponse({
      session: {
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
      },
    })
  } catch {
    return jsonResponse({ error: 'Unable to process login request.' }, 400)
  }
})
