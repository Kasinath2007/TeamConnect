-- Automatic History Cleanup Migration (Login History every 7 days, Activity History every 10 days)
-- Idempotent migration using Supabase pg_cron + pg_net + persisted interval tracking.

-- 1. Enable required scheduler extensions
CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- 2. Cleanup schedule & status metadata table (read-only for admins in UI; backend-only writes)
CREATE TABLE IF NOT EXISTS public.audit_cleanup_jobs (
  job_name text PRIMARY KEY CHECK (job_name IN ('login_history_cleanup', 'activity_history_cleanup')),
  title text NOT NULL,
  policy_message text NOT NULL,
  retention_days integer NOT NULL CHECK (retention_days > 0),
  interval_days integer NOT NULL CHECK (interval_days > 0),
  cron_expression text NOT NULL,
  cron_job_id bigint,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'running', 'succeeded', 'failed')),
  last_run_at timestamptz,
  next_run_at timestamptz NOT NULL,
  last_deleted_count integer NOT NULL DEFAULT 0,
  last_error text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_cleanup_jobs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.audit_cleanup_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.audit_cleanup_jobs TO authenticated;
GRANT ALL ON public.audit_cleanup_jobs TO service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'audit_cleanup_jobs'
      AND policyname = 'Admins can view audit cleanup schedules'
  ) THEN
    CREATE POLICY "Admins can view audit cleanup schedules"
      ON public.audit_cleanup_jobs
      FOR SELECT
      TO authenticated
      USING (public.has_role((SELECT auth.uid()), 'admin'));
  END IF;
END $$;

-- 3. Internal scheduler token table (never exposed to anon or authenticated clients)
CREATE TABLE IF NOT EXISTS public.audit_cleanup_secrets (
  id text PRIMARY KEY,
  token text NOT NULL,
  endpoint_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_cleanup_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.audit_cleanup_secrets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.audit_cleanup_secrets TO service_role;

INSERT INTO public.audit_cleanup_secrets (id, token, endpoint_url)
VALUES (
  'scheduler_token',
  encode(extensions.gen_random_bytes(32), 'hex'),
  'https://wfnkbjheqwcfitmbvxvl.supabase.co/functions/v1/cleanup-audit-history'
)
ON CONFLICT (id) DO NOTHING;

-- 4. Seed the two independent cleanup job definitions without overwriting existing run timestamps
INSERT INTO public.audit_cleanup_jobs (
  job_name,
  title,
  policy_message,
  retention_days,
  interval_days,
  cron_expression,
  status,
  next_run_at
)
VALUES
  (
    'login_history_cleanup',
    'Login History Cleanup',
    'Automatic cleanup: Every 7 days. Records older than 7 days are deleted.',
    7,
    7,
    '0 3 * * 0',
    'scheduled',
    -- Next Sunday 03:00 UTC
    CASE
      WHEN ((date_trunc('week', now() AT TIME ZONE 'UTC') + interval '6 days 3 hours') AT TIME ZONE 'UTC') > now()
        THEN (date_trunc('week', now() AT TIME ZONE 'UTC') + interval '6 days 3 hours') AT TIME ZONE 'UTC'
      ELSE (date_trunc('week', now() AT TIME ZONE 'UTC') + interval '13 days 3 hours') AT TIME ZONE 'UTC'
    END
  ),
  (
    'activity_history_cleanup',
    'Activity History Cleanup',
    'Automatic cleanup: Every 10 days. Records older than 10 days are deleted.',
    10,
    10,
    '0 3 * * *',
    'scheduled',
    -- Exact 10-day interval gated via persisted next_run_at
    (date_trunc('day', now() AT TIME ZONE 'UTC') + interval '10 days 3 hours') AT TIME ZONE 'UTC'
  )
ON CONFLICT (job_name) DO UPDATE SET
  title = EXCLUDED.title,
  policy_message = EXCLUDED.policy_message,
  retention_days = EXCLUDED.retention_days,
  interval_days = EXCLUDED.interval_days,
  cron_expression = EXCLUDED.cron_expression;

-- 5. Trusted backend scheduler trigger functions (revoked from PUBLIC/anon/authenticated)
CREATE OR REPLACE FUNCTION public.invoke_login_history_cleanup()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_secret record;
  v_request_id bigint;
BEGIN
  SELECT token, endpoint_url
  INTO v_secret
  FROM public.audit_cleanup_secrets
  WHERE id = 'scheduler_token';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cleanup scheduler secret not configured.';
  END IF;

  SELECT net.http_post(
    url := v_secret.endpoint_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cleanup-secret', v_secret.token
    ),
    body := jsonb_build_object('jobName', 'login_history_cleanup')
  ) INTO v_request_id;

  RETURN v_request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.invoke_login_history_cleanup() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.invoke_activity_history_cleanup()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_secret record;
  v_next_run timestamptz;
  v_request_id bigint;
BEGIN
  SELECT next_run_at
  INTO v_next_run
  FROM public.audit_cleanup_jobs
  WHERE job_name = 'activity_history_cleanup';

  -- Exact 10-day cadence guard (only runs when 10 days have elapsed)
  IF v_next_run IS NOT NULL AND now() + interval '1 minute' < v_next_run THEN
    RETURN 0;
  END IF;

  SELECT token, endpoint_url
  INTO v_secret
  FROM public.audit_cleanup_secrets
  WHERE id = 'scheduler_token';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cleanup scheduler secret not configured.';
  END IF;

  SELECT net.http_post(
    url := v_secret.endpoint_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cleanup-secret', v_secret.token
    ),
    body := jsonb_build_object('jobName', 'activity_history_cleanup')
  ) INTO v_request_id;

  RETURN v_request_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.invoke_activity_history_cleanup() FROM PUBLIC, anon, authenticated;

-- 6. Schedule both independent pg_cron jobs idempotently (upsert by jobname)
DO $$
DECLARE
  v_login_cron_id bigint;
  v_activity_cron_id bigint;
BEGIN
  SELECT cron.schedule(
    'login_history_cleanup_every_7_days',
    '0 3 * * 0',
    'SELECT public.invoke_login_history_cleanup();'
  ) INTO v_login_cron_id;

  SELECT cron.schedule(
    'activity_history_cleanup_every_10_days',
    '0 3 * * *',
    'SELECT public.invoke_activity_history_cleanup();'
  ) INTO v_activity_cron_id;

  UPDATE public.audit_cleanup_jobs
  SET cron_job_id = v_login_cron_id, updated_at = now()
  WHERE job_name = 'login_history_cleanup';

  UPDATE public.audit_cleanup_jobs
  SET cron_job_id = v_activity_cron_id, updated_at = now()
  WHERE job_name = 'activity_history_cleanup';
END $$;
