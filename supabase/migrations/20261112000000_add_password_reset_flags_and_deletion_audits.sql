-- Migration: Add forced temporary password change flags on profiles and immutable protected deletion audit logs

-- 1. Track required temporary password changes cleanly without exposing secrets
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS password_reset_required_at timestamptz NULL;

-- 2. Harden protect_profile_fields trigger so members cannot tamper with must_change_password or password_reset_required_at
CREATE OR REPLACE FUNCTION public.protect_profile_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() = OLD.id
     AND NOT public.has_role(auth.uid(), 'admin') THEN
    IF NEW.member_id IS DISTINCT FROM OLD.member_id
       OR NEW.approval_status IS DISTINCT FROM OLD.approval_status THEN
      RAISE EXCEPTION 'You cannot change your Member ID or approval status';
    END IF;

    IF (NEW.must_change_password IS DISTINCT FROM OLD.must_change_password
        OR NEW.password_reset_required_at IS DISTINCT FROM OLD.password_reset_required_at)
       AND coalesce(current_setting('app.allow_password_flag_reset', true), '') <> 'on' THEN
      RAISE EXCEPTION 'You cannot alter required password change status directly';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- 3. Authenticated RPC invoked strictly after supabase.auth.updateUser({ password }) succeeds
CREATE OR REPLACE FUNCTION public.complete_required_password_change()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_uid uuid;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  PERFORM set_config('app.allow_password_flag_reset', 'on', true);

  UPDATE public.profiles
  SET
    must_change_password = false,
    password_reset_required_at = NULL,
    updated_at = now()
  WHERE id = v_uid
    AND (must_change_password IS TRUE OR password_reset_required_at IS NOT NULL);
END;
$function$;

REVOKE ALL ON FUNCTION public.complete_required_password_change() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_required_password_change() TO authenticated;

-- 4. Protected History Deletion Audit Trail (survives Clear All Login History / Clear All Activity History)
CREATE TABLE IF NOT EXISTS public.history_deletion_audits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deleted_by uuid NULL,
  actor_member_id text NOT NULL DEFAULT '',
  actor_name text NOT NULL DEFAULT 'Administrator',
  history_category text NOT NULL CHECK (history_category IN ('login_history', 'activity_logs')),
  deletion_scope text NOT NULL CHECK (deletion_scope IN ('selected', 'date_range', 'clear_all')),
  deleted_count integer NOT NULL DEFAULT 0 CHECK (deleted_count >= 0),
  reason text NULL,
  date_from timestamptz NULL,
  date_to timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS history_deletion_audits_created_idx
  ON public.history_deletion_audits (created_at DESC);

CREATE INDEX IF NOT EXISTS history_deletion_audits_category_created_idx
  ON public.history_deletion_audits (history_category, created_at DESC);

ALTER TABLE public.history_deletion_audits ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.history_deletion_audits FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.history_deletion_audits TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'history_deletion_audits'
      AND policyname = 'Admins can read protected history deletion audits'
  ) THEN
    CREATE POLICY "Admins can read protected history deletion audits"
      ON public.history_deletion_audits
      FOR SELECT
      TO authenticated
      USING (public.has_role((SELECT auth.uid()), 'admin'));
  END IF;
END $$;
