-- TeamConnect Major Feature Upgrade Migration
-- Features:
--   1. Theme preference (light/dark) per authenticated user
--   2. Mandatory GitHub & LinkedIn profile URLs with format validation
--   3. Online presence tracking (heartbeat + 5-minute stale offline cron)
--   4. Events management, automated reminders (7d, 2d, night-before), auto-completion & retention
--   5. Real-time in-app notifications & preferences
--   6. Private one-to-one messaging with strict RLS & audited admin access

-- ============================================================================
-- 1. PROFILES UPGRADE: Theme, Social URLs, Presence, Notification Preferences
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS theme_preference text NOT NULL DEFAULT 'light',
  ADD COLUMN IF NOT EXISTS github_url text,
  ADD COLUMN IF NOT EXISTS linkedin_url text,
  ADD COLUMN IF NOT EXISTS last_seen_at timestamptz,
  ADD COLUMN IF NOT EXISTS is_online boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS notification_preferences jsonb NOT NULL DEFAULT jsonb_build_object(
    'group_messages', true,
    'private_messages', true,
    'event_reminders', true,
    'sound', false
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_theme_preference_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_theme_preference_check
      CHECK (theme_preference IN ('light', 'dark'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_github_url_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_github_url_check
      CHECK (
        github_url IS NULL
        OR github_url ~* '^https?://(www\.)?github\.com/[A-Za-z0-9_.-]+/?([?#].*)?$'
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_linkedin_url_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_linkedin_url_check
      CHECK (
        linkedin_url IS NULL
        OR linkedin_url ~* '^https?://([a-z]{2,3}\.)?linkedin\.com/(in|pub|company)/[A-Za-z0-9_%.-]+/?([?#].*)?$'
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_presence
  ON public.profiles (is_online, last_seen_at DESC);

-- ============================================================================
-- 2. PRESENCE HEARTBEAT & STALE CLEANUP
-- ============================================================================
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
    is_online = COALESCE(p_online, true)
  WHERE id = v_uid;
END;
$function$;

REVOKE ALL ON FUNCTION public.heartbeat_presence(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.heartbeat_presence(boolean) TO authenticated;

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
      last_seen_at IS NULL
      OR last_seen_at < now() - make_interval(mins => v_minutes)
    );

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$function$;

REVOKE ALL ON FUNCTION public.mark_stale_presence_offline(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_stale_presence_offline(integer) TO service_role;

-- ============================================================================
-- 3. EVENTS & AUTOMATED REMINDERS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) >= 2),
  description text NOT NULL DEFAULT '',
  event_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  location text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'upcoming' CHECK (status IN ('upcoming', 'ongoing', 'completed', 'archived')),
  is_published boolean NOT NULL DEFAULT true,
  completed_at timestamptz,
  retention_days integer NOT NULL DEFAULT 90 CHECK (retention_days > 0),
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT events_ends_after_starts_check CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_events_status_starts_at
  ON public.events (status, starts_at ASC);

CREATE INDEX IF NOT EXISTS idx_events_ends_at
  ON public.events (ends_at ASC);

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.events FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.events TO authenticated;
GRANT ALL ON public.events TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'events' AND policyname = 'Authenticated users can view published events'
  ) THEN
    CREATE POLICY "Authenticated users can view published events"
      ON public.events
      FOR SELECT
      TO authenticated
      USING (
        is_published = true
        OR public.has_role((SELECT auth.uid()), 'admin')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'events' AND policyname = 'Admins can insert events'
  ) THEN
    CREATE POLICY "Admins can insert events"
      ON public.events
      FOR INSERT
      TO authenticated
      WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'events' AND policyname = 'Admins can update events'
  ) THEN
    CREATE POLICY "Admins can update events"
      ON public.events
      FOR UPDATE
      TO authenticated
      USING (public.has_role((SELECT auth.uid()), 'admin'))
      WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'events' AND policyname = 'Admins can delete events'
  ) THEN
    CREATE POLICY "Admins can delete events"
      ON public.events
      FOR DELETE
      TO authenticated
      USING (public.has_role((SELECT auth.uid()), 'admin'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.event_reminders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  reminder_type text NOT NULL CHECK (reminder_type IN ('7_days_before', '2_days_before', 'night_before', 'manual_whatsapp')),
  scheduled_for timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'sent', 'failed', 'cancelled')),
  delivery_channel text NOT NULL DEFAULT 'in_app' CHECK (delivery_channel IN ('in_app', 'whatsapp_prepared', 'whatsapp_api')),
  prepared_message text NOT NULL DEFAULT '',
  sent_at timestamptz,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT event_reminders_unique_type UNIQUE (event_id, reminder_type)
);

CREATE INDEX IF NOT EXISTS idx_event_reminders_due
  ON public.event_reminders (status, scheduled_for ASC);

ALTER TABLE public.event_reminders ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.event_reminders FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.event_reminders TO authenticated;
GRANT ALL ON public.event_reminders TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'event_reminders' AND policyname = 'Authenticated users can view event reminders'
  ) THEN
    CREATE POLICY "Authenticated users can view event reminders"
      ON public.event_reminders
      FOR SELECT
      TO authenticated
      USING (
        public.has_role((SELECT auth.uid()), 'admin')
        OR EXISTS (
          SELECT 1 FROM public.events e
          WHERE e.id = event_reminders.event_id AND e.is_published = true
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'event_reminders' AND policyname = 'Admins can manage event reminders'
  ) THEN
    CREATE POLICY "Admins can manage event reminders"
      ON public.event_reminders
      FOR ALL
      TO authenticated
      USING (public.has_role((SELECT auth.uid()), 'admin'))
      WITH CHECK (public.has_role((SELECT auth.uid()), 'admin'));
  END IF;
END $$;

-- ============================================================================
-- 4. IN-APP NOTIFICATIONS (Real-Time Popup & Event Reminders)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.in_app_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('event_reminder', 'group_message', 'private_message', 'system')),
  title text NOT NULL,
  body text NOT NULL,
  link_path text,
  reference_id text,
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_in_app_notifications_dedup
  ON public.in_app_notifications (user_id, kind, reference_id)
  WHERE reference_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_in_app_notifications_user_unread
  ON public.in_app_notifications (user_id, is_read, created_at DESC);

ALTER TABLE public.in_app_notifications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.in_app_notifications FROM PUBLIC, anon;
GRANT SELECT, UPDATE ON public.in_app_notifications TO authenticated;
GRANT ALL ON public.in_app_notifications TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'in_app_notifications' AND policyname = 'Users can view own notifications'
  ) THEN
    CREATE POLICY "Users can view own notifications"
      ON public.in_app_notifications
      FOR SELECT
      TO authenticated
      USING ((SELECT auth.uid()) = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'in_app_notifications' AND policyname = 'Users can mark own notifications read'
  ) THEN
    CREATE POLICY "Users can mark own notifications read"
      ON public.in_app_notifications
      FOR UPDATE
      TO authenticated
      USING ((SELECT auth.uid()) = user_id)
      WITH CHECK ((SELECT auth.uid()) = user_id);
  END IF;
END $$;

-- ============================================================================
-- 5. PRIVATE ONE-TO-ONE MESSAGING & AUTHORIZED ADMIN AUDIT ACCESS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.private_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) > 0 AND char_length(content) <= 2000),
  is_read boolean NOT NULL DEFAULT false,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT private_messages_no_self_check CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS idx_private_messages_pair_created
  ON public.private_messages (sender_id, recipient_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_private_messages_recipient_unread
  ON public.private_messages (recipient_id, is_read, created_at DESC);

ALTER TABLE public.private_messages ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.private_messages FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON public.private_messages TO authenticated;
GRANT ALL ON public.private_messages TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'private_messages' AND policyname = 'Participants can read own private messages'
  ) THEN
    CREATE POLICY "Participants can read own private messages"
      ON public.private_messages
      FOR SELECT
      TO authenticated
      USING (
        (SELECT auth.uid()) = sender_id
        OR (SELECT auth.uid()) = recipient_id
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'private_messages' AND policyname = 'Authenticated users can send private messages as self'
  ) THEN
    CREATE POLICY "Authenticated users can send private messages as self"
      ON public.private_messages
      FOR INSERT
      TO authenticated
      WITH CHECK (
        (SELECT auth.uid()) = sender_id
        AND sender_id <> recipient_id
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'private_messages' AND policyname = 'Recipients can mark private messages read'
  ) THEN
    CREATE POLICY "Recipients can mark private messages read"
      ON public.private_messages
      FOR UPDATE
      TO authenticated
      USING ((SELECT auth.uid()) = recipient_id)
      WITH CHECK ((SELECT auth.uid()) = recipient_id);
  END IF;
END $$;

-- Authorized Admin Audit RPC for private messages (logs every audit read)
CREATE OR REPLACE FUNCTION public.admin_fetch_private_messages(
  p_member_id text DEFAULT NULL,
  p_other_member_id text DEFAULT NULL,
  p_limit integer DEFAULT 200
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
  v_m1 text := NULLIF(upper(trim(COALESCE(p_member_id, ''))), '');
  v_m2 text := NULLIF(upper(trim(COALESCE(p_other_member_id, ''))), '');
  v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 200), 1), 500);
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
      ELSE 'All Conversations'
    END,
    jsonb_build_object(
      'filter_member_id', v_m1,
      'filter_other_member_id', v_m2,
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
    OR sp.member_id = v_m1
    OR rp.member_id = v_m1
  )
  AND (
    v_m2 IS NULL
    OR (
      (sp.member_id = v_m1 AND rp.member_id = v_m2)
      OR (sp.member_id = v_m2 AND rp.member_id = v_m1)
    )
  )
  ORDER BY pm.created_at DESC
  LIMIT v_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_fetch_private_messages(text, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_fetch_private_messages(text, text, integer) TO authenticated;

-- ============================================================================
-- 6. REALTIME PUBLICATION
-- ============================================================================
DO $$
DECLARE
  v_table text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['private_messages', 'in_app_notifications', 'events', 'event_reminders', 'profiles']
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = v_table
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
    END IF;
  END LOOP;
END $$;

-- ============================================================================
-- 7. BACKEND CRON SCHEDULES (Presence Cleanup + Event Automation)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.invoke_event_automation()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_secret record;
  v_request_id bigint;
BEGIN
  SELECT token
  INTO v_secret
  FROM public.audit_cleanup_secrets
  WHERE id = 'scheduler_token'
  LIMIT 1;

  IF v_secret IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT net.http_post(
    url := 'https://wfnkbjheqwcfitmbvxvl.supabase.co/functions/v1/process-event-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-scheduler-token', v_secret.token
    ),
    body := jsonb_build_object('source', 'pg_cron')
  )
  INTO v_request_id;

  RETURN v_request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.invoke_event_automation() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_event_automation() TO service_role;

DO $$
DECLARE
  v_job_id bigint;
BEGIN
  -- Schedule presence stale check every minute
  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'teamconnect_presence_cleanup' LIMIT 1;
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;
  PERFORM cron.schedule(
    'teamconnect_presence_cleanup',
    '* * * * *',
    $cron$SELECT public.mark_stale_presence_offline(5);$cron$
  );

  -- Schedule event completion & reminder processing every 15 minutes
  SELECT jobid INTO v_job_id FROM cron.job WHERE jobname = 'teamconnect_event_automation' LIMIT 1;
  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;
  PERFORM cron.schedule(
    'teamconnect_event_automation',
    '*/15 * * * *',
    $cron$SELECT public.invoke_event_automation();$cron$
  );
END $$;
