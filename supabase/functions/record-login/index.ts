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

    const body = (await req.json().catch(() => ({}))) as { loginMethod?: unknown }
    const requestedMethod = body.loginMethod === 'member_id' ? 'member_id' : 'admin_email'

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: roleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', callerData.user.id)
      .maybeSingle()

    const accountRole = roleRow?.role === 'admin' ? 'admin' : roleRow?.role === 'member' ? 'member' : null
    if (!accountRole) {
      return jsonResponse({ error: 'Account role not authorized.' }, 403)
    }

    if (requestedMethod === 'admin_email' && accountRole !== 'admin') {
      return jsonResponse({ error: 'Administrator privileges required.' }, 403)
    }

    const { data: profileRow } = await adminClient
      .from('profiles')
      .select('member_id, full_name, display_name')
      .eq('id', callerData.user.id)
      .maybeSingle()

    const memberId = profileRow?.member_id ?? ''
    const fullName =
      profileRow?.full_name || profileRow?.display_name || memberId || 'Workspace User'

    // Deduplicate rapid duplicate invocation within 10s
    const cutoffIso = new Date(Date.now() - 10_000).toISOString()
    const { data: recent } = await adminClient
      .from('login_history')
      .select('id')
      .eq('user_id', callerData.user.id)
      .eq('login_method', requestedMethod)
      .gte('logged_in_at', cutoffIso)
      .limit(1)

    if (!recent || recent.length === 0) {
      await adminClient.from('login_history').insert({
        user_id: callerData.user.id,
        member_id: memberId,
        full_name: fullName,
        account_role: accountRole,
        login_method: requestedMethod,
        login_result: 'success',
      })
    }

    return jsonResponse({ recorded: true })
  } catch {
    return jsonResponse({ error: 'Unable to record login event.' }, 400)
  }
})
