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

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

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
      return jsonResponse({ error: 'Only administrators can delete audit history records.' }, 403)
    }

    const body = (await req.json()) as Record<string, unknown>
    const historyCategory =
      body.historyCategory === 'login_history' || body.historyCategory === 'activity_logs'
        ? body.historyCategory
        : ''
    const mode =
      body.mode === 'selected' || body.mode === 'date_range' || body.mode === 'clear_all'
        ? body.mode
        : ''
    const previewOnly = body.previewOnly === true

    if (!historyCategory) {
      return jsonResponse({ error: 'Invalid history category.' }, 400)
    }
    if (!mode) {
      return jsonResponse({ error: 'Deletion mode must be selected, date_range, or clear_all.' }, 400)
    }

    const timestampColumn = historyCategory === 'login_history' ? 'logged_in_at' : 'created_at'

    let selectedLoginIds: string[] = []
    let selectedActivityIds: number[] = []
    let dateFromIso: string | null = null
    let dateToIso: string | null = null

    if (mode === 'selected') {
      const rawIds = Array.isArray(body.ids) ? body.ids : []
      if (historyCategory === 'login_history') {
        selectedLoginIds = Array.from(
          new Set(
            rawIds
              .filter((value): value is string => typeof value === 'string')
              .map((value) => value.trim())
              .filter((value) => UUID_REGEX.test(value)),
          ),
        )
        if (selectedLoginIds.length === 0) {
          return jsonResponse({ error: 'Please select at least one valid login record to delete.' }, 400)
        }
        if (selectedLoginIds.length > 500) {
          return jsonResponse({ error: 'Select up to 500 records per batch.' }, 400)
        }
      } else {
        selectedActivityIds = Array.from(
          new Set(
            rawIds
              .map((value) => (typeof value === 'number' ? value : Number(String(value).trim())))
              .filter((value) => Number.isSafeInteger(value) && value > 0),
          ),
        )
        if (selectedActivityIds.length === 0) {
          return jsonResponse({ error: 'Please select at least one valid activity record to delete.' }, 400)
        }
        if (selectedActivityIds.length > 500) {
          return jsonResponse({ error: 'Select up to 500 records per batch.' }, 400)
        }
      }
    } else if (mode === 'date_range') {
      const rawFrom = typeof body.dateFrom === 'string' ? body.dateFrom.trim() : ''
      const rawTo = typeof body.dateTo === 'string' ? body.dateTo.trim() : ''

      if (!rawFrom && !rawTo) {
        return jsonResponse({ error: 'Please specify a start date or end date for cleanup.' }, 400)
      }

      if (rawFrom) {
        const parsedFrom = Date.parse(rawFrom)
        if (Number.isNaN(parsedFrom)) {
          return jsonResponse({ error: 'Invalid start date format.' }, 400)
        }
        dateFromIso = new Date(parsedFrom).toISOString()
      }

      if (rawTo) {
        const parsedTo = Date.parse(rawTo)
        if (Number.isNaN(parsedTo)) {
          return jsonResponse({ error: 'Invalid end date format.' }, 400)
        }
        dateToIso = new Date(parsedTo).toISOString()
      }

      if (dateFromIso && dateToIso && Date.parse(dateFromIso) > Date.parse(dateToIso)) {
        return jsonResponse({ error: 'Start date must be before or equal to end date.' }, 400)
      }
    } else if (mode === 'clear_all' && !previewOnly) {
      const expectedPhrase =
        historyCategory === 'login_history'
          ? 'CLEAR ALL LOGIN HISTORY'
          : 'CLEAR ALL ACTIVITY HISTORY'
      const providedPhrase =
        typeof body.confirmPhrase === 'string' ? body.confirmPhrase.trim().toUpperCase() : ''

      if (providedPhrase !== expectedPhrase) {
        return jsonResponse(
          { error: `Confirmation text must match "${expectedPhrase}" exactly.` },
          400,
        )
      }
    }

    if (previewOnly) {
      let countQuery = adminClient
        .from(historyCategory)
        .select('id', { count: 'exact', head: true })

      if (mode === 'selected') {
        countQuery = countQuery.in(
          'id',
          historyCategory === 'login_history' ? selectedLoginIds : selectedActivityIds,
        )
      } else if (mode === 'date_range') {
        if (dateFromIso) countQuery = countQuery.gte(timestampColumn, dateFromIso)
        if (dateToIso) countQuery = countQuery.lte(timestampColumn, dateToIso)
      } else {
        countQuery = countQuery.not('id', 'is', null)
      }

      const { count, error: previewErr } = await countQuery
      if (previewErr) {
        return jsonResponse({ error: previewErr.message }, 500)
      }

      return jsonResponse({ previewCount: count ?? 0 })
    }

    const { data: actorProfile } = await adminClient
      .from('profiles')
      .select('member_id, full_name, display_name')
      .eq('id', callerData.user.id)
      .maybeSingle()

    const actorMemberId = actorProfile?.member_id ?? ''
    const actorName =
      actorProfile?.full_name || actorProfile?.display_name || actorMemberId || 'Administrator'

    const rawReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 300) : ''
    const reason = rawReason.length > 0 ? rawReason : null

    let deleteQuery = adminClient.from(historyCategory).delete({ count: 'exact' })

    if (mode === 'selected') {
      deleteQuery = deleteQuery.in(
        'id',
        historyCategory === 'login_history' ? selectedLoginIds : selectedActivityIds,
      )
    } else if (mode === 'date_range') {
      if (dateFromIso) deleteQuery = deleteQuery.gte(timestampColumn, dateFromIso)
      if (dateToIso) deleteQuery = deleteQuery.lte(timestampColumn, dateToIso)
    } else {
      deleteQuery = deleteQuery.not('id', 'is', null)
    }

    const { count: deletedCountRaw, error: deleteErr } = await deleteQuery
    if (deleteErr) {
      return jsonResponse({ error: deleteErr.message }, 500)
    }

    const deletedCount = deletedCountRaw ?? 0

    // Protected immutable deletion audit record (never cleared by Clear All Activity History)
    const { error: auditErr } = await adminClient.from('history_deletion_audits').insert({
      deleted_by: callerData.user.id,
      actor_member_id: actorMemberId,
      actor_name: actorName,
      history_category: historyCategory,
      deletion_scope: mode,
      deleted_count: deletedCount,
      reason,
      date_from: dateFromIso,
      date_to: dateToIso,
    })

    if (auditErr) {
      return jsonResponse({ error: auditErr.message }, 500)
    }

    // When Login History is cleared/deleted, also surface the security event in Activity History
    if (historyCategory === 'login_history' && deletedCount > 0) {
      const scopeLabel =
        mode === 'clear_all'
          ? 'all login history records'
          : mode === 'date_range'
            ? 'login history records in selected date range'
            : `${deletedCount} selected login history record(s)`

      await adminClient.from('activity_logs').insert({
        user_id: callerData.user.id,
        category: 'security',
        actor_member_id: actorMemberId,
        actor_name: actorName,
        actor_role: 'admin',
        action: 'Login history manually deleted',
        target_type: 'login_history',
        target_id: null,
        target_label: `${deletedCount} record(s)`,
        status: 'success',
        details: {
          summary: `Administrator ${actorName} deleted ${deletedCount} ${scopeLabel}${reason ? ` (Reason: ${reason})` : ''}.`,
          deleted_count: deletedCount,
          deletion_scope: mode,
          reason,
          date_from: dateFromIso,
          date_to: dateToIso,
        },
      })
    }

    return jsonResponse({
      deleted: true,
      historyCategory,
      mode,
      deletedCount,
    })
  } catch {
    return jsonResponse({ error: 'Unable to delete history records.' }, 400)
  }
})
