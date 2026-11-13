-- ============================================================================
-- Migration: 20261113120000_meeting_history_retention_and_cleanup.sql
-- Description: Automatic 7-day meeting history retention and daily cleanup
-- ============================================================================

-- 1. Ensure ended_at column exists and add trigger to populate ended_at on meeting completion
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND table_name = 'meetings' 
      AND column_name = 'ended_at'
  ) THEN
    ALTER TABLE public.meetings ADD COLUMN ended_at timestamptz DEFAULT NULL;
  END IF;
END $$;

-- 2. Trigger function to automatically set ended_at when meeting ends
CREATE OR REPLACE FUNCTION public.fn_set_meeting_ended_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.status IN ('ended', 'cancelled') AND OLD.status NOT IN ('ended', 'cancelled') THEN
    IF NEW.ended_at IS NULL THEN
      NEW.ended_at := now();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_set_meeting_ended_at ON public.meetings;
CREATE TRIGGER trg_set_meeting_ended_at
BEFORE UPDATE OF status ON public.meetings
FOR EACH ROW
EXECUTE FUNCTION public.fn_set_meeting_ended_at();

-- 3. Cleanup function for meetings older than 7 days
CREATE OR REPLACE FUNCTION public.cleanup_expired_meeting_history()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cutoff timestamptz;
  v_deleted integer := 0;
BEGIN
  v_cutoff := now() - interval '7 days';

  -- Delete associated child records first if not cascaded
  DELETE FROM public.meeting_chat
  WHERE meeting_id IN (
    SELECT id FROM public.meetings
    WHERE status IN ('ended', 'cancelled')
      AND COALESCE(ended_at, created_at) < v_cutoff
  );

  DELETE FROM public.meeting_invitations
  WHERE meeting_id IN (
    SELECT id FROM public.meetings
    WHERE status IN ('ended', 'cancelled')
      AND COALESCE(ended_at, created_at) < v_cutoff
  );

  DELETE FROM public.meeting_participants
  WHERE meeting_id IN (
    SELECT id FROM public.meetings
    WHERE status IN ('ended', 'cancelled')
      AND COALESCE(ended_at, created_at) < v_cutoff
  );

  DELETE FROM public.meeting_history
  WHERE meeting_id IN (
    SELECT id FROM public.meetings
    WHERE status IN ('ended', 'cancelled')
      AND COALESCE(ended_at, created_at) < v_cutoff
  ) OR created_at < v_cutoff;

  -- Delete expired meetings
  WITH deleted AS (
    DELETE FROM public.meetings
    WHERE status IN ('ended', 'cancelled')
      AND COALESCE(ended_at, created_at) < v_cutoff
    RETURNING id
  )
  SELECT count(*) INTO v_deleted FROM deleted;

  RETURN v_deleted;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cleanup_expired_meeting_history() TO authenticated, service_role;

-- 4. Schedule daily cron job via pg_cron if extension is available
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid)
    FROM cron.job
    WHERE jobname = 'meeting_history_cleanup_every_7_days';

    PERFORM cron.schedule(
      'meeting_history_cleanup_every_7_days',
      '0 3 * * *',
      'SELECT public.cleanup_expired_meeting_history();'
    );
  END IF;
END $$;
