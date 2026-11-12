import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cleanup-secret',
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

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

type CleanupJobName = 'login_history_cleanup' | 'activity_history_cleanup'

const JOB_CONFIG: Record<
  CleanupJobName,
  {
    table: 'login_history' | 'activity_logs'
    timestampCol: 'logged_in_at' | 'created_at'
    retentionDays: number
    intervalDays: number
  }
> = {
  login_history_cleanup: {
    table: 'login_history',
    timestampCol: 'logged_in_at',
    retentionDays: 7,
    intervalDays: 7,
  },
  activity_history_cleanup: {
    table: 'activity_logs',
    timestampCol: 'created_at',
    retentionDays: 10,
    intervalDays: 10,
  },
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = getEnvKey('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEYS')

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Scheduler service is not configured.' }, 500)
    }

    const providedSecret = (req.headers.get('x-cleanup-secret') ?? '').trim()
    if (!providedSecret) {
      return jsonResponse({ error: 'Unauthorized cleanup request.' }, 401)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const { data: secretRow, error: secretErr } = await adminClient
      .from('audit_cleanup_secrets')
      .select('token')
      .eq('id', 'scheduler_token')
      .maybeSingle()

    if (secretErr || !secretRow?.token || !timingSafeEqual(providedSecret, secretRow.token)) {
      return jsonResponse({ error: 'Forbidden: invalid cleanup scheduler token.' }, 403)
    }

    const body = (await req.json().catch(() => ({}))) as {
      jobName?: unknown
      force?: unknown
    }
    const rawJobName = typeof body.jobName === 'string' ? body.jobName : ''
    if (rawJobName !== 'login_history_cleanup' && rawJobName !== 'activity_history_cleanup') {
      return jsonResponse({ error: 'Invalid cleanup jobName.' }, 400)
    }

    const jobName: CleanupJobName = rawJobName
    const cfg = JOB_CONFIG[jobName]
    const force = body.force === true

    const { data: jobState, error: jobFetchErr } = await adminClient
      .from('audit_cleanup_jobs')
      .select('*')
      .eq('job_name', jobName)
      .maybeSingle()

    if (jobFetchErr || !jobState) {
      return jsonResponse({ error: 'Cleanup job metadata record not found.' }, 404)
    }

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()

    // Enforce persisted interval gate so daily pg_cron tick executes activity cleanup strictly every 10 days
    if (!force && jobState.next_run_at) {
      const nextDueMs = Date.parse(jobState.next_run_at)
      if (!Number.isNaN(nextDueMs) && nowMs + 60_000 < nextDueMs) {
        return jsonResponse({
          jobName,
          skipped: true,
          reason: 'Scheduled interval not yet elapsed.',
          nextRunAt: jobState.next_run_at,
        })
      }
    }

    await adminClient
      .from('audit_cleanup_jobs')
      .update({ status: 'running', last_error: null, updated_at: nowIso })
      .eq('job_name', jobName)

    const cutoffIso = new Date(nowMs - cfg.retentionDays * 86_400_000).toISOString()

    const { data: deletedRows, error: deleteErr } = await adminClient
      .from(cfg.table)
      .delete()
      .lt(cfg.timestampCol, cutoffIso)
      .select('id')

    if (deleteErr) {
      await adminClient
        .from('audit_cleanup_jobs')
        .update({
          status: 'failed',
          last_error: deleteErr.message,
          updated_at: new Date().toISOString(),
        })
        .eq('job_name', jobName)

      return jsonResponse({ error: deleteErr.message }, 500)
    }

    const deletedCount = Array.isArray(deletedRows) ? deletedRows.length : 0
    const anchoredHourMs = Math.floor(nowMs / 3_600_000) * 3_600_000
    const nextRunIso = new Date(anchoredHourMs + cfg.intervalDays * 86_400_000).toISOString()

    await adminClient
      .from('audit_cleanup_jobs')
      .update({
        status: 'succeeded',
        last_run_at: nowIso,
        next_run_at: nextRunIso,
        last_deleted_count: deletedCount,
        last_error: null,
        updated_at: nowIso,
      })
      .eq('job_name', jobName)

    return jsonResponse({
      jobName,
      skipped: false,
      deletedCount,
      cutoffIso,
      lastRunAt: nowIso,
      nextRunAt: nextRunIso,
    })
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to execute scheduled cleanup.' },
      500,
    )
  }
})
