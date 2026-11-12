import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-scheduler-token',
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
      // Ignore
    }
  }
  return ''
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = getEnvKey('SUPABASE_SERVICE_ROLE_KEY', 'SERVICE_ROLE_KEY')

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Missing backend service role configuration' }, 500)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // Check optional JSON body for force parameter
    let force = false
    try {
      const body = await req.json()
      if (body && typeof body.force === 'boolean') {
        force = body.force
      }
    } catch {
      // No JSON body passed, defaults to false
    }

    // Call the database backup procedure
    const { data, error } = await adminClient.rpc('run_scheduled_chat_backup', {
      p_force: force,
    })

    if (error) {
      return jsonResponse({ error: error.message }, 500)
    }

    return jsonResponse({
      success: true,
      data,
    })
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Internal server error' },
      500,
    )
  }
})
