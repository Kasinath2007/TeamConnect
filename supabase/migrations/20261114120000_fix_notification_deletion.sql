-- ============================================================================
-- Migration: 20261114120000_fix_notification_deletion.sql
-- Description: Permanently fix notification deletion by granting DELETE
--              privileges to authenticated role, enforcing strict RLS scoping,
--              and adding secure RPC deletion helpers.
-- ============================================================================

-- 1. Ensure authenticated users have full required table privileges
GRANT SELECT, INSERT, UPDATE, DELETE ON public.in_app_notifications TO authenticated;
GRANT ALL ON public.in_app_notifications TO service_role;

-- 2. Drop legacy DELETE policy if exists and recreate with strict user scoping
DROP POLICY IF EXISTS "Users can delete own notifications" ON public.in_app_notifications;

CREATE POLICY "Users can delete own notifications"
  ON public.in_app_notifications
  FOR DELETE
  TO authenticated
  USING ((SELECT auth.uid()) = user_id);

-- 3. Atomic single-notification deletion RPC (Security Definer scoped to calling user)
CREATE OR REPLACE FUNCTION public.delete_user_notification(p_notification_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller uuid;
  v_deleted integer;
BEGIN
  v_caller := auth.uid();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.in_app_notifications
  WHERE id = p_notification_id
    AND user_id = v_caller;

  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN (v_deleted > 0);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_user_notification(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_user_notification(uuid) TO authenticated;

-- 4. Atomic clear-all notifications RPC (Security Definer scoped to calling user)
CREATE OR REPLACE FUNCTION public.clear_all_user_notifications()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller uuid;
  v_count integer;
BEGIN
  v_caller := auth.uid();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  DELETE FROM public.in_app_notifications
  WHERE user_id = v_caller;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.clear_all_user_notifications() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_all_user_notifications() TO authenticated;
