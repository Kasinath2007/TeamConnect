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

const REMINDER_LABELS: Record<string, string> = {
  '7_days_before': '7 Days Reminder',
  '2_days_before': '2 Days Reminder',
  night_before: 'Night-Before Reminder',
  manual_whatsapp: 'Event Reminder',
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
    const anonKey = getEnvKey('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEYS')

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Edge function environment not configured.' }, 500)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    // Authorize either via internal scheduler token OR authenticated admin user
    const schedulerHeader = req.headers.get('x-scheduler-token') ?? ''
    let authorized = false

    if (schedulerHeader) {
      const { data: secretRow } = await adminClient
        .from('audit_cleanup_secrets')
        .select('token')
        .eq('id', 'scheduler_token')
        .maybeSingle()

      if (secretRow?.token && timingSafeEqual(schedulerHeader, secretRow.token)) {
        authorized = true
      }
    }

    if (!authorized && anonKey) {
      const authHeader = req.headers.get('Authorization') ?? ''
      const bearer = authHeader.replace(/^Bearer\s+/i, '').trim()
      if (bearer) {
        const anonClient = createClient(supabaseUrl, anonKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
        const { data: callerData } = await anonClient.auth.getUser(bearer)
        if (callerData?.user) {
          const { data: roleRow } = await adminClient
            .from('user_roles')
            .select('role')
            .eq('user_id', callerData.user.id)
            .maybeSingle()
          if (roleRow?.role === 'admin') {
            authorized = true
          }
        }
      }
    }

    if (!authorized) {
      return jsonResponse({ error: 'Unauthorized.' }, 401)
    }

    let reqBody: Record<string, unknown> = {}
    try {
      reqBody = (await req.json()) as Record<string, unknown>
    } catch {
      reqBody = {}
    }
    const testReminderId =
      typeof reqBody.reminderId === 'string' && reqBody.reminderId.trim()
        ? reqBody.reminderId.trim()
        : null

    const nowIso = new Date().toISOString()

    // 1. Auto-mark events ongoing when starts_at <= now < ends_at
    const { data: ongoingUpdated } = await adminClient
      .from('events')
      .update({ status: 'ongoing', updated_at: nowIso })
      .eq('status', 'upcoming')
      .lte('starts_at', nowIso)
      .gt('ends_at', nowIso)
      .select('id')

    // 2. Auto-mark events completed when ends_at <= now
    const { data: completedUpdated } = await adminClient
      .from('events')
      .update({
        status: 'completed',
        completed_at: nowIso,
        updated_at: nowIso,
      })
      .in('status', ['upcoming', 'ongoing'])
      .lte('ends_at', nowIso)
      .select('id')

    // Cancel any unsent scheduled reminders on completed/archived events
    if (completedUpdated && completedUpdated.length > 0) {
      const completedIds = completedUpdated.map((e) => e.id)
      await adminClient
        .from('event_reminders')
        .update({ status: 'cancelled', updated_at: nowIso })
        .in('event_id', completedIds)
        .eq('status', 'scheduled')
    }

    // 3. Retention cleanup: only delete completed/archived events past their retention_days
    const { data: candidateEvents } = await adminClient
      .from('events')
      .select('id, completed_at, ends_at, retention_days')
      .in('status', ['completed', 'archived'])

    let purgedCount = 0
    if (candidateEvents && candidateEvents.length > 0) {
      const nowMs = Date.now()
      const expiredIds = candidateEvents
        .filter((ev) => {
          const refTime = new Date(ev.completed_at ?? ev.ends_at).getTime()
          const retentionMs = (ev.retention_days ?? 90) * 24 * 60 * 60 * 1000
          return nowMs - refTime >= retentionMs
        })
        .map((ev) => ev.id)

      if (expiredIds.length > 0) {
        const { error: delErr } = await adminClient
          .from('events')
          .delete()
          .in('id', expiredIds)
        if (!delErr) {
          purgedCount = expiredIds.length
        }
      }
    }

    // 4. Process due scheduled reminders (or specific test reminder) for published upcoming events
    let dueQuery = adminClient
      .from('event_reminders')
      .select(
        'id, event_id, reminder_type, prepared_message, scheduled_for, events!inner(id, title, event_date, start_time, end_time, location, status, is_published)',
      )

    if (testReminderId) {
      dueQuery = dueQuery.eq('id', testReminderId)
    } else {
      dueQuery = dueQuery.eq('status', 'scheduled').lte('scheduled_for', nowIso)
    }

    const { data: dueReminders, error: dueErr } = await dueQuery

    if (dueErr) {
      return jsonResponse({ error: dueErr.message }, 500)
    }

    let remindersSent = 0
    let notificationsInserted = 0

    if (dueReminders && dueReminders.length > 0) {
      const { data: recipients } = await adminClient
        .from('profiles')
        .select('id, approval_status')
        .eq('approval_status', 'approved')

      const recipientIds = (recipients ?? []).map((r) => r.id)

      for (const rem of dueReminders) {
        const ev = Array.isArray(rem.events) ? rem.events[0] : rem.events
        if (!ev || !ev.is_published || ev.status !== 'upcoming') {
          await adminClient
            .from('event_reminders')
            .update({ status: 'cancelled', updated_at: nowIso })
            .eq('id', rem.id)
          continue
        }

        const label = REMINDER_LABELS[rem.reminder_type] ?? 'Event Reminder'
        const title = `${label}: ${ev.title}`
        let timingMsg = 'Your event is coming up soon.'
        if (rem.reminder_type === 'night_before') {
          timingMsg = 'Your event is coming up tomorrow.'
        } else if (rem.reminder_type === '2_days_before') {
          timingMsg = 'Your event is coming up in 2 days.'
        } else if (rem.reminder_type === '7_days_before') {
          timingMsg = 'Your event is coming up in 7 days.'
        }

        const timeStr = String(ev.start_time).slice(0, 5)
        const locationStr = ev.location ? ` at ${ev.location}` : ''
        const bodyText = `Reminder: ${timingMsg} (${ev.event_date} • ${timeStr}${locationStr})`

        if (recipientIds.length > 0) {
          const rows = recipientIds.map((uid) => ({
            user_id: uid,
            kind: 'event_reminder',
            title,
            body: bodyText,
            link_path: '/events',
            reference_id: `${rem.event_id}:${rem.reminder_type}`,
          }))

          const { data: insertedRows, error: notifErr } = await adminClient
            .from('in_app_notifications')
            .upsert(rows, {
              onConflict: 'user_id,kind,reference_id',
              ignoreDuplicates: true,
            })
            .select('id')

          if (notifErr) {
            await adminClient
              .from('event_reminders')
              .update({
                status: 'failed',
                error_message: notifErr.message,
                updated_at: nowIso,
              })
              .eq('id', rem.id)
            continue
          }
          notificationsInserted += insertedRows?.length ?? 0
        }

        await adminClient
          .from('event_reminders')
          .update({
            status: 'sent',
            sent_at: nowIso,
            error_message: null,
            updated_at: nowIso,
          })
          .eq('id', rem.id)

        remindersSent += 1
      }
    }

    return jsonResponse({
      ok: true,
      ongoingUpdated: ongoingUpdated?.length ?? 0,
      completedUpdated: completedUpdated?.length ?? 0,
      purgedCount,
      remindersSent,
      notificationsInserted,
    })
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unable to process event reminders.' },
      500,
    )
  }
})
