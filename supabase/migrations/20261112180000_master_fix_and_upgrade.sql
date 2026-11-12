-- ============================================================================
-- Migration: 20261112180000_master_fix_and_upgrade.sql
-- Description: Master fixes for presence tracking, admin private message audit,
--              in-app event reminder dispatching, and notification indexing.
-- ============================================================================

-- 1. PROFILES: ADD last_active_at AND SYNC WITH last_seen_at
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'last_active_at'
  ) THEN
    ALTER TABLE public.profiles ADD COLUMN last_active_at timestamptz DEFAULT now();
  END IF;
END $$;

UPDATE public.profiles
SET last_active_at = COALESCE(last_seen_at, now())
WHERE last_active_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_last_active_at
ON public.profiles (last_active_at DESC, is_online);

-- 2. ENHANCED HEARTBEAT RPC
CREATE OR REPLACE FUNCTION public.heartbeat_presence(p_online boolean DEFAULT true)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  UPDATE public.profiles
  SET
    last_seen_at = now(),
    last_active_at = now(),
    is_online = COALESCE(p_online, true)
  WHERE id = v_uid;
END;
$function$;

REVOKE ALL ON FUNCTION public.heartbeat_presence(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heartbeat_presence(boolean) TO authenticated;

-- 3. ENHANCED STALE PRESENCE CLEANUP
CREATE OR REPLACE FUNCTION public.mark_stale_presence_offline(p_threshold_minutes integer DEFAULT 5)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_updated integer := 0;
  v_minutes integer := GREATEST(1, COALESCE(p_threshold_minutes, 5));
BEGIN
  UPDATE public.profiles
  SET is_online = false
  WHERE is_online = true
    AND (
      COALESCE(last_active_at, last_seen_at) IS NULL
      OR COALESCE(last_active_at, last_seen_at) < now() - make_interval(mins => v_minutes)
    );

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_stale_presence_offline(integer) FROM PUBLIC, anon, authenticated;

-- 4. CONVERSATION AUDIT SUMMARY RPC FOR ADMIN
CREATE OR REPLACE FUNCTION public.admin_get_private_conversations_summary()
RETURNS TABLE (
  participant_a_id uuid,
  participant_a_member_id text,
  participant_a_name text,
  participant_b_id uuid,
  participant_b_member_id text,
  participant_b_name text,
  total_messages bigint,
  unread_messages bigint,
  last_message_content text,
  last_message_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required to audit private messages';
  END IF;

  RETURN QUERY
  WITH paired AS (
    SELECT
      pm.id,
      CASE WHEN pm.sender_id < pm.recipient_id THEN pm.sender_id ELSE pm.recipient_id END AS u1_id,
      CASE WHEN pm.sender_id < pm.recipient_id THEN pm.recipient_id ELSE pm.sender_id END AS u2_id,
      pm.content,
      pm.is_read,
      pm.created_at,
      ROW_NUMBER() OVER(
        PARTITION BY CASE WHEN pm.sender_id < pm.recipient_id THEN pm.sender_id ELSE pm.recipient_id END,
                     CASE WHEN pm.sender_id < pm.recipient_id THEN pm.recipient_id ELSE pm.sender_id END
        ORDER BY pm.created_at DESC
      ) as rn
    FROM public.private_messages pm
  ),
  aggregated AS (
    SELECT
      p.u1_id,
      p.u2_id,
      COUNT(*)::bigint AS msg_count,
      COUNT(CASE WHEN NOT p.is_read THEN 1 END)::bigint AS unread_count,
      MAX(p.created_at) AS latest_at
    FROM paired p
    GROUP BY p.u1_id, p.u2_id
  )
  SELECT
    agg.u1_id AS participant_a_id,
    p1.member_id AS participant_a_member_id,
    COALESCE(NULLIF(p1.full_name, ''), NULLIF(p1.display_name, ''), p1.member_id) AS participant_a_name,
    agg.u2_id AS participant_b_id,
    p2.member_id AS participant_b_member_id,
    COALESCE(NULLIF(p2.full_name, ''), NULLIF(p2.display_name, ''), p2.member_id) AS participant_b_name,
    agg.msg_count AS total_messages,
    agg.unread_count AS unread_messages,
    latest.content AS last_message_content,
    agg.latest_at AS last_message_at
  FROM aggregated agg
  JOIN paired latest ON latest.u1_id = agg.u1_id AND latest.u2_id = agg.u2_id AND latest.rn = 1
  JOIN public.profiles p1 ON p1.id = agg.u1_id
  JOIN public.profiles p2 ON p2.id = agg.u2_id
  ORDER BY agg.latest_at DESC;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_get_private_conversations_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_get_private_conversations_summary() TO authenticated;

-- 5. ENHANCED ADMIN FETCH PRIVATE MESSAGES (SEARCH BY SENDER/RECIPIENT MEMBER ID OR UUID)
CREATE OR REPLACE FUNCTION public.admin_fetch_private_messages(
  p_member_id text DEFAULT NULL,
  p_other_member_id text DEFAULT NULL,
  p_limit integer DEFAULT 300
)
RETURNS TABLE (
  id uuid,
  sender_id uuid,
  sender_member_id text,
  sender_name text,
  recipient_id uuid,
  recipient_member_id text,
  recipient_name text,
  content text,
  is_read boolean,
  read_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_m1 text := NULLIF(trim(COALESCE(p_member_id, '')), '');
  v_m2 text := NULLIF(trim(COALESCE(p_other_member_id, '')), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 300), 1), 1000);
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required to audit private messages';
  END IF;

  PERFORM public.write_audit_log(
    v_uid,
    'security',
    'admin_viewed_private_messages',
    'private_messages',
    COALESCE(v_m1, 'all'),
    CASE
      WHEN v_m1 IS NOT NULL AND v_m2 IS NOT NULL THEN v_m1 || ' <-> ' || v_m2
      WHEN v_m1 IS NOT NULL THEN 'Member ' || v_m1
      ELSE 'All Private Conversations'
    END,
    jsonb_build_object(
      'filter_sender_or_pair', v_m1,
      'filter_other', v_m2,
      'limit', v_limit
    ),
    'success',
    'admin'
  );

  RETURN QUERY
  SELECT
    pm.id,
    pm.sender_id,
    sp.member_id AS sender_member_id,
    COALESCE(NULLIF(sp.full_name, ''), NULLIF(sp.display_name, ''), sp.member_id) AS sender_name,
    pm.recipient_id,
    rp.member_id AS recipient_member_id,
    COALESCE(NULLIF(rp.full_name, ''), NULLIF(rp.display_name, ''), rp.member_id) AS recipient_name,
    pm.content,
    pm.is_read,
    pm.read_at,
    pm.created_at
  FROM public.private_messages pm
  JOIN public.profiles sp ON sp.id = pm.sender_id
  JOIN public.profiles rp ON rp.id = pm.recipient_id
  WHERE (
    v_m1 IS NULL
    OR sp.member_id ILIKE ('%' || v_m1 || '%')
    OR rp.member_id ILIKE ('%' || v_m1 || '%')
    OR sp.id::text = v_m1
    OR rp.id::text = v_m1
  )
  AND (
    v_m2 IS NULL
    OR (
      (
        (sp.member_id ILIKE ('%' || v_m1 || '%') OR sp.id::text = v_m1)
        AND (rp.member_id ILIKE ('%' || v_m2 || '%') OR rp.id::text = v_m2)
      )
      OR
      (
        (sp.member_id ILIKE ('%' || v_m2 || '%') OR sp.id::text = v_m2)
        AND (rp.member_id ILIKE ('%' || v_m1 || '%') OR rp.id::text = v_m1)
      )
    )
  )
  ORDER BY pm.created_at DESC
  LIMIT v_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_fetch_private_messages(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fetch_private_messages(text, text, integer) TO authenticated;

-- 6. ADMIN DISPATCH / TEST-TRIGGER EVENT REMINDER RPC
CREATE OR REPLACE FUNCTION public.admin_dispatch_event_reminder(
  p_reminder_id uuid,
  p_force boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_rem record;
  v_ev record;
  v_notif_count integer := 0;
  v_recipients uuid[];
  v_now timestamptz := now();
  v_label text;
  v_title text;
  v_body text;
BEGIN
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required to dispatch event reminders';
  END IF;

  SELECT * INTO v_rem
  FROM public.event_reminders
  WHERE id = p_reminder_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event reminder not found';
  END IF;

  SELECT * INTO v_ev
  FROM public.events
  WHERE id = v_rem.event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event not found';
  END IF;

  -- Format reminder label
  CASE v_rem.reminder_type
    WHEN '7_days_before' THEN v_label := '7 Days Reminder';
    WHEN '2_days_before' THEN v_label := '2 Days Reminder';
    WHEN 'night_before' THEN v_label := 'Night-Before Reminder';
    ELSE v_label := 'Event Reminder';
  END CASE;

  v_title := v_label || ': ' || v_ev.title;
  v_body := 'Reminder: Your event is coming up (' || v_ev.event_date::text || ' ' || substring(v_ev.start_time::text from 1 for 5) || '). Location: ' || COALESCE(NULLIF(v_ev.location, ''), 'TBA');

  -- Collect approved member IDs
  SELECT array_agg(id) INTO v_recipients
  FROM public.profiles
  WHERE approval_status = 'approved';

  IF v_recipients IS NOT NULL AND array_length(v_recipients, 1) > 0 THEN
    INSERT INTO public.in_app_notifications (
      user_id,
      kind,
      title,
      body,
      link_path,
      reference_id,
      created_at
    )
    SELECT
      u,
      'event_reminder',
      v_title,
      v_body,
      '/events',
      v_rem.event_id::text || ':' || v_rem.reminder_type || ':' || (CASE WHEN p_force THEN to_char(v_now, 'YYYYMMDDHH24MISS') ELSE 'std' END),
      v_now
    FROM unnest(v_recipients) AS u
    ON CONFLICT (user_id, kind, reference_id) DO NOTHING;

    GET DIAGNOSTICS v_notif_count = ROW_COUNT;
  END IF;

  UPDATE public.event_reminders
  SET
    status = 'sent',
    sent_at = v_now,
    error_message = NULL,
    updated_at = v_now
  WHERE id = p_reminder_id;

  RETURN jsonb_build_object(
    'success', true,
    'reminder_id', p_reminder_id,
    'event_id', v_rem.event_id,
    'event_title', v_ev.title,
    'notifications_dispatched', v_notif_count,
    'sent_at', v_now
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_dispatch_event_reminder(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_dispatch_event_reminder(uuid, boolean) TO authenticated;
