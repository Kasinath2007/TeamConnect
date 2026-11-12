-- 1. Separate Login History Table & Strict RLS
CREATE TABLE IF NOT EXISTS public.login_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_id text NOT NULL DEFAULT '',
  full_name text NOT NULL DEFAULT '',
  account_role text NOT NULL CHECK (account_role IN ('admin', 'member')),
  login_method text NOT NULL CHECK (login_method IN ('member_id', 'admin_email')),
  login_result text NOT NULL DEFAULT 'success' CHECK (login_result IN ('success')),
  logged_in_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS login_history_logged_in_at_idx
  ON public.login_history (logged_in_at DESC);

CREATE INDEX IF NOT EXISTS login_history_user_id_logged_in_idx
  ON public.login_history (user_id, logged_in_at DESC);

CREATE INDEX IF NOT EXISTS login_history_role_logged_in_idx
  ON public.login_history (account_role, logged_in_at DESC);

ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.login_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.login_history TO authenticated;
GRANT ALL ON public.login_history TO service_role;

DROP POLICY IF EXISTS "Admins can view all login history" ON public.login_history;
CREATE POLICY "Admins can view all login history"
  ON public.login_history
  FOR SELECT
  TO authenticated
  USING (public.has_role((SELECT auth.uid()), 'admin'));

-- 2. Enhance existing activity_logs table with structured audit columns & immutability
ALTER TABLE public.activity_logs
  ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS actor_member_id text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS actor_name text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS actor_role text NOT NULL DEFAULT 'system',
  ADD COLUMN IF NOT EXISTS target_type text,
  ADD COLUMN IF NOT EXISTS target_id text,
  ADD COLUMN IF NOT EXISTS target_label text,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'success';

CREATE INDEX IF NOT EXISTS activity_logs_created_at_idx
  ON public.activity_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS activity_logs_category_created_at_idx
  ON public.activity_logs (category, created_at DESC);

CREATE INDEX IF NOT EXISTS activity_logs_user_id_created_at_idx
  ON public.activity_logs (user_id, created_at DESC);

DROP POLICY IF EXISTS "Admins can insert activity logs" ON public.activity_logs;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.activity_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.activity_logs TO authenticated;
GRANT ALL ON public.activity_logs TO service_role;

-- Backfill actor metadata and categories on historical activity_logs rows
UPDATE public.activity_logs al
SET
  actor_member_id = coalesce(p.member_id, ''),
  actor_name = coalesce(nullif(p.full_name, ''), nullif(p.display_name, ''), p.member_id, 'System User'),
  actor_role = coalesce(ur.role, 'system'),
  category = CASE
    WHEN al.action ILIKE '%status%' OR al.action ILIKE '%password%' THEN 'security'
    WHEN al.action ILIKE '%member%' AND al.action NOT ILIKE '%team%' AND al.action NOT ILIKE '%role%' THEN 'member'
    WHEN al.action ILIKE '%team%' THEN 'team'
    WHEN al.action ILIKE '%project%' THEN 'project'
    WHEN al.action ILIKE '%role%' THEN 'role'
    WHEN al.action ILIKE '%logo%' OR al.action ILIKE '%login page%' OR al.action ILIKE '%branding%' THEN 'branding'
    WHEN al.action ILIKE '%chat%' OR al.action ILIKE '%message%' THEN 'chat'
    ELSE coalesce(nullif(al.category, ''), 'system')
  END
FROM public.profiles p
LEFT JOIN public.user_roles ur ON ur.user_id = p.id
WHERE al.user_id = p.id
  AND (al.actor_name = '' OR al.actor_role = 'system');

-- 3. Internal server-side audit helper (not directly callable by clients)
CREATE OR REPLACE FUNCTION public.write_audit_log(
  p_actor_id uuid,
  p_category text,
  p_action text,
  p_target_type text DEFAULT NULL,
  p_target_id text DEFAULT NULL,
  p_target_label text DEFAULT NULL,
  p_details jsonb DEFAULT '{}'::jsonb,
  p_status text DEFAULT 'success',
  p_actor_role_override text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_member_id text := '';
  v_actor_name text := 'System';
  v_actor_role text := 'system';
BEGIN
  IF p_actor_id IS NOT NULL THEN
    SELECT
      coalesce(p.member_id, ''),
      coalesce(nullif(p.full_name, ''), nullif(p.display_name, ''), nullif(p.member_id, ''), 'Member')
    INTO v_member_id, v_actor_name
    FROM public.profiles p
    WHERE p.id = p_actor_id;

    SELECT coalesce(p_actor_role_override, ur.role, 'member')
    INTO v_actor_role
    FROM public.user_roles ur
    WHERE ur.user_id = p_actor_id;

    IF v_actor_role IS NULL THEN
      v_actor_role := coalesce(p_actor_role_override, 'system');
    END IF;
    IF v_actor_name IS NULL THEN
      v_actor_name := 'User';
    END IF;
  END IF;

  INSERT INTO public.activity_logs (
    user_id,
    category,
    actor_member_id,
    actor_name,
    actor_role,
    action,
    target_type,
    target_id,
    target_label,
    status,
    details
  )
  VALUES (
    p_actor_id,
    coalesce(nullif(p_category, ''), 'system'),
    coalesce(v_member_id, ''),
    coalesce(v_actor_name, 'System'),
    coalesce(v_actor_role, 'system'),
    p_action,
    p_target_type,
    p_target_id,
    p_target_label,
    coalesce(nullif(p_status, ''), 'success'),
    coalesce(p_details, '{}'::jsonb)
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.write_audit_log(uuid, text, text, text, text, text, jsonb, text, text) FROM PUBLIC, anon, authenticated;

-- 4. Authenticated RPC to record password change events safely (never logs secrets)
CREATE OR REPLACE FUNCTION public.log_password_changed()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_target_label text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT coalesce(nullif(p.full_name, ''), p.member_id, 'Account Owner') ||
         CASE WHEN coalesce(p.member_id, '') <> '' THEN format(' (%s)', p.member_id) ELSE '' END
  INTO v_target_label
  FROM public.profiles p
  WHERE p.id = v_uid;

  PERFORM public.write_audit_log(
    v_uid,
    'security',
    'Password changed',
    'member',
    v_uid::text,
    v_target_label,
    jsonb_build_object('summary', 'Account password was changed successfully.'),
    'success',
    NULL
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.log_password_changed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_password_changed() TO authenticated;

-- 5. Database Audit Triggers for Direct Authenticated Writes
CREATE OR REPLACE FUNCTION public.audit_profiles_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_target_label text;
  v_changes text[] := '{}'::text[];
  v_status_action text;
  v_photo_summary text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN new;
  END IF;

  v_target_label := coalesce(nullif(new.full_name, ''), nullif(new.display_name, ''), new.member_id) ||
    CASE WHEN coalesce(new.member_id, '') <> '' THEN format(' (%s)', new.member_id) ELSE '' END;

  -- Status workflow transitions
  IF new.approval_status IS DISTINCT FROM old.approval_status THEN
    v_status_action := CASE
      WHEN new.approval_status = 'approved' AND old.approval_status = 'pending' THEN 'Member approved'
      WHEN new.approval_status = 'rejected' THEN 'Member rejected'
      WHEN new.approval_status = 'suspended' THEN 'Member suspended'
      WHEN new.approval_status = 'approved' AND old.approval_status IN ('suspended', 'rejected') THEN 'Member reactivated'
      ELSE 'Account status updated'
    END;

    PERFORM public.write_audit_log(
      v_uid,
      'security',
      v_status_action,
      'member',
      new.id::text,
      v_target_label,
      jsonb_build_object(
        'summary',
        format('Account status changed from %s to %s.', initcap(old.approval_status), initcap(new.approval_status)),
        'previous_status', old.approval_status,
        'next_status', new.approval_status,
        'target_member_id', new.member_id
      )
    );
  END IF;

  -- Profile photo changes
  IF new.avatar_url IS DISTINCT FROM old.avatar_url THEN
    v_photo_summary := CASE
      WHEN new.avatar_url IS NULL THEN 'Profile photo removed.'
      WHEN old.avatar_url IS NULL THEN 'Profile photo uploaded.'
      ELSE 'Profile photo updated.'
    END;

    PERFORM public.write_audit_log(
      v_uid,
      'profile',
      'Profile photo changed',
      'member',
      new.id::text,
      v_target_label,
      jsonb_build_object(
        'summary', v_photo_summary,
        'target_member_id', new.member_id
      )
    );
  END IF;

  -- Profile text & detail changes with field-level diff summary
  IF new.member_id IS DISTINCT FROM old.member_id THEN
    v_changes := array_append(v_changes, format('Member ID changed from %s to %s.', old.member_id, new.member_id));
  END IF;
  IF new.full_name IS DISTINCT FROM old.full_name THEN
    v_changes := array_append(
      v_changes,
      format('Full name changed from %s to %s.', coalesce(nullif(old.full_name, ''), 'Empty'), coalesce(nullif(new.full_name, ''), 'Empty'))
    );
  END IF;
  IF new.display_name IS DISTINCT FROM old.display_name THEN
    v_changes := array_append(
      v_changes,
      format('Display name changed from %s to %s.', coalesce(nullif(old.display_name, ''), 'None'), coalesce(nullif(new.display_name, ''), 'None'))
    );
  END IF;
  IF new.department IS DISTINCT FROM old.department THEN
    v_changes := array_append(
      v_changes,
      format('Department changed from %s to %s.', coalesce(nullif(old.department, ''), 'Unassigned'), coalesce(nullif(new.department, ''), 'Unassigned'))
    );
  END IF;
  IF new.job_title IS DISTINCT FROM old.job_title THEN
    v_changes := array_append(
      v_changes,
      format('Job title changed from %s to %s.', coalesce(nullif(old.job_title, ''), 'None'), coalesce(nullif(new.job_title, ''), 'None'))
    );
  END IF;
  IF new.skills IS DISTINCT FROM old.skills THEN
    v_changes := array_append(v_changes, 'Skills updated.');
  END IF;
  IF new.responsibilities IS DISTINCT FROM old.responsibilities THEN
    v_changes := array_append(v_changes, 'Responsibilities updated.');
  END IF;
  IF new.bio IS DISTINCT FROM old.bio THEN
    v_changes := array_append(v_changes, 'Biography updated.');
  END IF;

  IF cardinality(v_changes) > 0 THEN
    PERFORM public.write_audit_log(
      v_uid,
      CASE WHEN v_uid = new.id THEN 'profile' ELSE 'member' END,
      CASE WHEN v_uid = new.id THEN 'Member profile updated' ELSE 'Member edited' END,
      'member',
      new.id::text,
      v_target_label,
      jsonb_build_object(
        'summary', array_to_string(v_changes, ' '),
        'changes', to_jsonb(v_changes),
        'target_member_id', new.member_id
      )
    );
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS audit_profiles_update_trigger ON public.profiles;
CREATE TRIGGER audit_profiles_update_trigger
  AFTER UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_profiles_update();

-- Private contact details: log ONLY which fields were updated, never private values
CREATE OR REPLACE FUNCTION public.audit_private_details_write()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_fields text[] := '{}'::text[];
  v_target_label text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN new;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF nullif(coalesce(new.phone, ''), '') IS NOT NULL THEN
      v_fields := array_append(v_fields, 'phone');
    END IF;
    IF new.date_of_birth IS NOT NULL THEN
      v_fields := array_append(v_fields, 'date of birth');
    END IF;
    IF nullif(coalesce(new.address, ''), '') IS NOT NULL THEN
      v_fields := array_append(v_fields, 'address');
    END IF;
  ELSE
    IF new.phone IS DISTINCT FROM old.phone THEN
      v_fields := array_append(v_fields, 'phone');
    END IF;
    IF new.date_of_birth IS DISTINCT FROM old.date_of_birth THEN
      v_fields := array_append(v_fields, 'date of birth');
    END IF;
    IF new.address IS DISTINCT FROM old.address THEN
      v_fields := array_append(v_fields, 'address');
    END IF;
  END IF;

  IF cardinality(v_fields) > 0 THEN
    SELECT coalesce(nullif(p.full_name, ''), p.member_id, 'Member') ||
           CASE WHEN coalesce(p.member_id, '') <> '' THEN format(' (%s)', p.member_id) ELSE '' END
    INTO v_target_label
    FROM public.profiles p
    WHERE p.id = new.user_id;

    PERFORM public.write_audit_log(
      v_uid,
      'profile',
      'Member details updated',
      'member',
      new.user_id::text,
      v_target_label,
      jsonb_build_object(
        'summary', format('Updated private contact fields (%s).', array_to_string(v_fields, ', ')),
        'fields', to_jsonb(v_fields)
      )
    );
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS audit_private_details_write_trigger ON public.private_details;
CREATE TRIGGER audit_private_details_write_trigger
  AFTER INSERT OR UPDATE ON public.private_details
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_private_details_write();

-- Teams triggers
CREATE OR REPLACE FUNCTION public.audit_teams_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_changes text[] := '{}'::text[];
  v_old_leader text;
  v_new_leader text;
  v_action text := 'Team updated';
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN coalesce(new, old);
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit_log(
      v_uid,
      'team',
      'Team created',
      'team',
      new.id::text,
      new.name,
      jsonb_build_object('summary', format('Created team "%s".', new.name))
    );
    RETURN new;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.write_audit_log(
      v_uid,
      'team',
      'Team deleted',
      'team',
      old.id::text,
      old.name,
      jsonb_build_object('summary', format('Deleted team "%s".', old.name))
    );
    RETURN old;
  END IF;

  IF new.name IS DISTINCT FROM old.name THEN
    v_changes := array_append(v_changes, format('Team renamed from "%s" to "%s".', old.name, new.name));
  END IF;
  IF new.description IS DISTINCT FROM old.description THEN
    v_changes := array_append(v_changes, 'Team description updated.');
  END IF;
  IF new.is_active IS DISTINCT FROM old.is_active THEN
    v_changes := array_append(
      v_changes,
      CASE WHEN new.is_active THEN 'Team reactivated.' ELSE 'Team deactivated.' END
    );
  END IF;
  IF new.photo_url IS DISTINCT FROM old.photo_url THEN
    v_changes := array_append(
      v_changes,
      CASE WHEN new.photo_url IS NULL THEN 'Team photo removed.' ELSE 'Team photo updated.' END
    );
  END IF;
  IF new.leader_id IS DISTINCT FROM old.leader_id THEN
    SELECT coalesce(nullif(full_name, ''), member_id) INTO v_old_leader FROM public.profiles WHERE id = old.leader_id;
    SELECT coalesce(nullif(full_name, ''), member_id) INTO v_new_leader FROM public.profiles WHERE id = new.leader_id;
    v_changes := array_append(
      v_changes,
      format('Team leader changed from %s to %s.', coalesce(v_old_leader, 'Unassigned'), coalesce(v_new_leader, 'Unassigned'))
    );
    IF cardinality(v_changes) = 1 THEN
      v_action := 'Team leader updated';
    END IF;
  END IF;
  IF new.leader_responsibilities IS DISTINCT FROM old.leader_responsibilities THEN
    v_changes := array_append(v_changes, 'Team leader responsibilities updated.');
  END IF;

  IF cardinality(v_changes) > 0 THEN
    PERFORM public.write_audit_log(
      v_uid,
      'team',
      v_action,
      'team',
      new.id::text,
      new.name,
      jsonb_build_object('summary', array_to_string(v_changes, ' '), 'changes', to_jsonb(v_changes))
    );
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS audit_teams_change_trigger ON public.teams;
CREATE TRIGGER audit_teams_change_trigger
  AFTER INSERT OR UPDATE OR DELETE ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_teams_change();

CREATE OR REPLACE FUNCTION public.audit_team_members_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_team_name text;
  v_member_label text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN coalesce(new, old);
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_team_name FROM public.teams WHERE id = new.team_id;
    SELECT coalesce(nullif(full_name, ''), member_id, 'Member') INTO v_member_label FROM public.profiles WHERE id = new.user_id;
    PERFORM public.write_audit_log(
      v_uid,
      'team',
      CASE WHEN v_uid = new.user_id AND NOT public.has_role(v_uid, 'admin') THEN 'Member joined team' ELSE 'Team member assigned' END,
      'team',
      new.team_id::text,
      coalesce(v_team_name, 'Team'),
      jsonb_build_object('summary', format('%s added to team "%s".', coalesce(v_member_label, 'Member'), coalesce(v_team_name, 'Team')))
    );
    RETURN new;
  ELSE
    SELECT name INTO v_team_name FROM public.teams WHERE id = old.team_id;
    SELECT coalesce(nullif(full_name, ''), member_id, 'Member') INTO v_member_label FROM public.profiles WHERE id = old.user_id;
    PERFORM public.write_audit_log(
      v_uid,
      'team',
      'Team member removed',
      'team',
      old.team_id::text,
      coalesce(v_team_name, 'Team'),
      jsonb_build_object('summary', format('%s removed from team "%s".', coalesce(v_member_label, 'Member'), coalesce(v_team_name, 'Team')))
    );
    RETURN old;
  END IF;
END;
$function$;

DROP TRIGGER IF EXISTS audit_team_members_change_trigger ON public.team_members;
CREATE TRIGGER audit_team_members_change_trigger
  AFTER INSERT OR DELETE ON public.team_members
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_team_members_change();

-- Projects trigger
CREATE OR REPLACE FUNCTION public.audit_projects_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_changes text[] := '{}'::text[];
  v_old_team text;
  v_new_team text;
  v_old_leader text;
  v_new_leader text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN coalesce(new, old);
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit_log(
      v_uid,
      'project',
      'Project created',
      'project',
      new.id::text,
      new.name,
      jsonb_build_object('summary', format('Created project "%s" (status: %s).', new.name, replace(new.status, '_', ' ')))
    );
    RETURN new;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.write_audit_log(
      v_uid,
      'project',
      'Project deleted',
      'project',
      old.id::text,
      old.name,
      jsonb_build_object('summary', format('Deleted project "%s".', old.name))
    );
    RETURN old;
  END IF;

  IF new.name IS DISTINCT FROM old.name THEN
    v_changes := array_append(v_changes, format('Project renamed from "%s" to "%s".', old.name, new.name));
  END IF;
  IF new.status IS DISTINCT FROM old.status THEN
    v_changes := array_append(
      v_changes,
      format('Status changed from %s to %s.', replace(old.status, '_', ' '), replace(new.status, '_', ' '))
    );
  END IF;
  IF new.progress IS DISTINCT FROM old.progress THEN
    v_changes := array_append(v_changes, format('Progress changed from %s%% to %s%%.', old.progress, new.progress));
  END IF;
  IF new.team_id IS DISTINCT FROM old.team_id THEN
    SELECT name INTO v_old_team FROM public.teams WHERE id = old.team_id;
    SELECT name INTO v_new_team FROM public.teams WHERE id = new.team_id;
    v_changes := array_append(
      v_changes,
      format('Assigned team changed from %s to %s.', coalesce(v_old_team, 'Unassigned'), coalesce(v_new_team, 'Unassigned'))
    );
  END IF;
  IF new.leader_id IS DISTINCT FROM old.leader_id THEN
    SELECT coalesce(nullif(full_name, ''), member_id) INTO v_old_leader FROM public.profiles WHERE id = old.leader_id;
    SELECT coalesce(nullif(full_name, ''), member_id) INTO v_new_leader FROM public.profiles WHERE id = new.leader_id;
    v_changes := array_append(
      v_changes,
      format('Project leader changed from %s to %s.', coalesce(v_old_leader, 'Unassigned'), coalesce(v_new_leader, 'Unassigned'))
    );
  END IF;
  IF new.description IS DISTINCT FROM old.description THEN
    v_changes := array_append(v_changes, 'Project description updated.');
  END IF;
  IF new.outcome IS DISTINCT FROM old.outcome THEN
    v_changes := array_append(v_changes, 'Project outcome updated.');
  END IF;

  IF cardinality(v_changes) > 0 THEN
    PERFORM public.write_audit_log(
      v_uid,
      'project',
      'Project updated',
      'project',
      new.id::text,
      new.name,
      jsonb_build_object('summary', array_to_string(v_changes, ' '), 'changes', to_jsonb(v_changes))
    );
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS audit_projects_change_trigger ON public.projects;
CREATE TRIGGER audit_projects_change_trigger
  AFTER INSERT OR UPDATE OR DELETE ON public.projects
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_projects_change();

-- Roles & member_roles triggers
CREATE OR REPLACE FUNCTION public.audit_roles_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_changes text[] := '{}'::text[];
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN coalesce(new, old);
  END IF;

  IF TG_OP = 'INSERT' THEN
    PERFORM public.write_audit_log(
      v_uid,
      'role',
      'Role created',
      'role',
      new.id::text,
      new.name,
      jsonb_build_object('summary', format('Created organizational role "%s".', new.name))
    );
    RETURN new;
  END IF;

  IF TG_OP = 'DELETE' THEN
    PERFORM public.write_audit_log(
      v_uid,
      'role',
      'Role deleted',
      'role',
      old.id::text,
      old.name,
      jsonb_build_object('summary', format('Deleted organizational role "%s".', old.name))
    );
    RETURN old;
  END IF;

  IF new.name IS DISTINCT FROM old.name THEN
    v_changes := array_append(v_changes, format('Role renamed from "%s" to "%s".', old.name, new.name));
  END IF;
  IF new.description IS DISTINCT FROM old.description THEN
    v_changes := array_append(v_changes, 'Role description updated.');
  END IF;
  IF new.responsibilities IS DISTINCT FROM old.responsibilities THEN
    v_changes := array_append(v_changes, 'Role responsibilities updated.');
  END IF;

  IF cardinality(v_changes) > 0 THEN
    PERFORM public.write_audit_log(
      v_uid,
      'role',
      'Role updated',
      'role',
      new.id::text,
      new.name,
      jsonb_build_object('summary', array_to_string(v_changes, ' '), 'changes', to_jsonb(v_changes))
    );
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS audit_roles_change_trigger ON public.roles;
CREATE TRIGGER audit_roles_change_trigger
  AFTER INSERT OR UPDATE OR DELETE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_roles_change();

CREATE OR REPLACE FUNCTION public.audit_member_roles_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_role_name text;
  v_member_label text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN coalesce(new, old);
  END IF;

  IF TG_OP = 'INSERT' THEN
    SELECT name INTO v_role_name FROM public.roles WHERE id = new.role_id;
    SELECT coalesce(nullif(full_name, ''), member_id, 'Member') INTO v_member_label FROM public.profiles WHERE id = new.user_id;
    PERFORM public.write_audit_log(
      v_uid,
      'role',
      'Role assigned',
      'role',
      new.role_id::text,
      coalesce(v_role_name, 'Role'),
      jsonb_build_object('summary', format('Assigned role "%s" to %s.', coalesce(v_role_name, 'Role'), coalesce(v_member_label, 'Member')))
    );
    RETURN new;
  ELSE
    SELECT name INTO v_role_name FROM public.roles WHERE id = old.role_id;
    SELECT coalesce(nullif(full_name, ''), member_id, 'Member') INTO v_member_label FROM public.profiles WHERE id = old.user_id;
    PERFORM public.write_audit_log(
      v_uid,
      'role',
      'Role unassigned',
      'role',
      old.role_id::text,
      coalesce(v_role_name, 'Role'),
      jsonb_build_object('summary', format('Removed role "%s" from %s.', coalesce(v_role_name, 'Role'), coalesce(v_member_label, 'Member')))
    );
    RETURN old;
  END IF;
END;
$function$;

DROP TRIGGER IF EXISTS audit_member_roles_change_trigger ON public.member_roles;
CREATE TRIGGER audit_member_roles_change_trigger
  AFTER INSERT OR DELETE ON public.member_roles
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_member_roles_change();

-- App settings (website branding & login appearance)
CREATE OR REPLACE FUNCTION public.audit_app_settings_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_summary text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN new;
  END IF;

  IF new.key = 'website_branding' THEN
    IF TG_OP = 'UPDATE' AND (new.value ->> 'logo_url') IS NULL AND (old.value ->> 'logo_url') IS NOT NULL THEN
      v_summary := 'Removed TeamConnect website logo.';
    ELSIF TG_OP = 'INSERT' OR ((new.value ->> 'logo_url') IS DISTINCT FROM (old.value ->> 'logo_url')) THEN
      v_summary := 'Updated TeamConnect website logo image.';
    ELSIF TG_OP = 'UPDATE' AND ((new.value ->> 'logo_size') IS DISTINCT FROM (old.value ->> 'logo_size')) THEN
      v_summary := format(
        'Changed website logo size from %spx to %spx.',
        coalesce(old.value ->> 'logo_size', '40'),
        coalesce(new.value ->> 'logo_size', '40')
      );
    ELSE
      v_summary := 'Updated website branding configuration.';
    END IF;

    PERFORM public.write_audit_log(
      v_uid,
      'branding',
      'Website branding changed',
      'setting',
      new.key,
      'Website Branding',
      jsonb_build_object('summary', v_summary)
    );
  ELSIF new.key = 'login_appearance' THEN
    IF (new.value ->> 'display_image_url') IS NULL THEN
      v_summary := 'Removed login page display photo.';
    ELSE
      v_summary := 'Updated login page display photo.';
    END IF;

    PERFORM public.write_audit_log(
      v_uid,
      'branding',
      'Login appearance changed',
      'setting',
      new.key,
      'Login Appearance',
      jsonb_build_object('summary', v_summary)
    );
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS audit_app_settings_change_trigger ON public.app_settings;
CREATE TRIGGER audit_app_settings_change_trigger
  AFTER INSERT OR UPDATE ON public.app_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_app_settings_change();

-- Group message moderation trigger (logs sender metadata safely, never logs deleted content)
CREATE OR REPLACE FUNCTION public.audit_group_messages_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_sender_label text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR current_setting('app.audit_skip', true) = 'on' THEN
    RETURN old;
  END IF;

  SELECT coalesce(nullif(p.full_name, ''), p.member_id, 'Member') ||
         CASE WHEN coalesce(p.member_id, '') <> '' THEN format(' (%s)', p.member_id) ELSE '' END
  INTO v_sender_label
  FROM public.profiles p
  WHERE p.id = old.sender_id;

  PERFORM public.write_audit_log(
    v_uid,
    'chat',
    'Group chat message deleted',
    'message',
    old.id::text,
    coalesce(v_sender_label, 'Group Message'),
    jsonb_build_object(
      'summary', format('Moderated and removed a group chat message from %s.', coalesce(v_sender_label, 'a member')),
      'sender_id', old.sender_id
    )
  );

  RETURN old;
END;
$function$;

DROP TRIGGER IF EXISTS audit_group_messages_delete_trigger ON public.group_messages;
CREATE TRIGGER audit_group_messages_delete_trigger
  AFTER DELETE ON public.group_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_group_messages_delete();

-- 6. Upgrade RPCs to emit crisp single-row structured audit logs without duplicates
CREATE OR REPLACE FUNCTION public.member_join_team(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_status text;
  v_team record;
  v_count integer;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  SELECT approval_status
  INTO v_status
  FROM public.profiles
  WHERE id = v_uid;

  IF v_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Your account must be approved to join a team.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.team_members WHERE user_id = v_uid
  ) THEN
    RAISE EXCEPTION 'You are already assigned to a team. Contact an administrator to change teams.';
  END IF;

  SELECT id, name, max_members, is_active
  INTO v_team
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected team is not available.';
  END IF;

  IF NOT v_team.is_active THEN
    RAISE EXCEPTION 'Selected team is not available.';
  END IF;

  SELECT count(*)::integer
  INTO v_count
  FROM public.team_members
  WHERE team_id = p_team_id;

  IF v_count >= v_team.max_members THEN
    RAISE EXCEPTION 'Team "%" is full (%/% members).',
      v_team.name, v_count, v_team.max_members;
  END IF;

  PERFORM set_config('app.audit_skip', 'on', true);

  INSERT INTO public.team_members (team_id, user_id)
  VALUES (p_team_id, v_uid);

  PERFORM public.write_audit_log(
    v_uid,
    'team',
    'Member joined team',
    'team',
    p_team_id::text,
    v_team.name,
    jsonb_build_object('summary', format('Joined team "%s" (%s/%s members).', v_team.name, v_count + 1, v_team.max_members))
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'team_name', v_team.name,
    'member_count', v_count + 1,
    'max_members', v_team.max_members
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_assign_team_members(p_team_id uuid, p_member_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_team record;
  v_unique_ids uuid[];
  v_target_count integer;
  v_invalid_count integer;
  v_member_names text;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required.';
  END IF;

  SELECT id, name, leader_id, max_members, is_active
  INTO v_team
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found.';
  END IF;

  SELECT coalesce(array_agg(DISTINCT x.uid), '{}'::uuid[])
  INTO v_unique_ids
  FROM unnest(coalesce(p_member_ids, '{}'::uuid[])) AS x(uid)
  WHERE x.uid IS NOT NULL;

  v_target_count := coalesce(cardinality(v_unique_ids), 0);

  IF v_target_count > v_team.max_members THEN
    RAISE EXCEPTION 'Team "%" allows a maximum of % members.',
      v_team.name, v_team.max_members;
  END IF;

  IF v_team.leader_id IS NOT NULL
     AND NOT (v_team.leader_id = ANY(v_unique_ids)) THEN
    RAISE EXCEPTION 'Reassign or remove the team leader before removing them from this team.';
  END IF;

  SELECT count(*)::integer
  INTO v_invalid_count
  FROM unnest(v_unique_ids) AS x(uid)
  LEFT JOIN public.profiles p ON p.id = x.uid
  WHERE p.id IS NULL OR p.approval_status IS DISTINCT FROM 'approved';

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Only existing, approved members can be assigned to a team.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_unique_ids) AS x(uid)
    JOIN public.team_members tm ON tm.user_id = x.uid
    WHERE tm.team_id <> p_team_id
  ) THEN
    RAISE EXCEPTION 'One or more selected members already belong to another team. Remove them from that team first.';
  END IF;

  IF NOT v_team.is_active AND EXISTS (
    SELECT 1
    FROM unnest(v_unique_ids) AS x(uid)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = p_team_id AND tm.user_id = x.uid
    )
  ) THEN
    RAISE EXCEPTION 'This team is inactive and cannot accept new members.';
  END IF;

  PERFORM set_config('app.audit_skip', 'on', true);

  DELETE FROM public.team_members
  WHERE team_id = p_team_id
    AND NOT (user_id = ANY(v_unique_ids));

  IF v_target_count > 0 THEN
    INSERT INTO public.team_members (team_id, user_id)
    SELECT p_team_id, x.uid
    FROM unnest(v_unique_ids) AS x(uid)
    ON CONFLICT (team_id, user_id) DO NOTHING;
  END IF;

  SELECT string_agg(coalesce(nullif(p.full_name, ''), p.member_id), ', ')
  INTO v_member_names
  FROM unnest(v_unique_ids) AS x(uid)
  JOIN public.profiles p ON p.id = x.uid;

  PERFORM public.write_audit_log(
    v_uid,
    'team',
    'Team members updated',
    'team',
    p_team_id::text,
    v_team.name,
    jsonb_build_object(
      'summary',
      CASE
        WHEN v_target_count = 0 THEN format('Cleared all assigned members from team "%s".', v_team.name)
        ELSE format('Updated members on team "%s" (%s/%s): %s.', v_team.name, v_target_count, v_team.max_members, coalesce(v_member_names, 'Assigned'))
      END,
      'member_count', v_target_count
    )
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'member_count', v_target_count,
    'max_members', v_team.max_members
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.admin_save_team(
  p_team_id uuid,
  p_name text,
  p_description text,
  p_leader_id uuid,
  p_leader_responsibilities text,
  p_member_ids uuid[],
  p_photo_url text DEFAULT NULL::text,
  p_photo_path text DEFAULT NULL::text
)
RETURNS public.teams
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_unique_ids uuid[];
  v_member_count integer;
  v_invalid_count integer;
  v_saved public.teams;
  v_clean_name text;
  v_leader_label text;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required.';
  END IF;

  v_clean_name := trim(coalesce(p_name, ''));

  IF v_clean_name = '' THEN
    RAISE EXCEPTION 'Team name is required.';
  END IF;

  SELECT coalesce(array_agg(DISTINCT x.uid), '{}'::uuid[])
  INTO v_unique_ids
  FROM unnest(coalesce(p_member_ids, '{}'::uuid[])) AS x(uid)
  WHERE x.uid IS NOT NULL;

  IF p_leader_id IS NOT NULL
     AND NOT (p_leader_id = ANY(v_unique_ids)) THEN
    RAISE EXCEPTION 'The selected team leader must be included in the team members.';
  END IF;

  v_member_count := coalesce(cardinality(v_unique_ids), 0);

  IF v_member_count > 5 THEN
    RAISE EXCEPTION 'A team cannot have more than 5 members, including its leader.';
  END IF;

  SELECT count(*)::integer
  INTO v_invalid_count
  FROM unnest(v_unique_ids) AS x(uid)
  LEFT JOIN public.profiles p ON p.id = x.uid
  WHERE p.id IS NULL OR p.approval_status IS DISTINCT FROM 'approved';

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Only existing, approved members can be assigned to a team.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_unique_ids) AS x(uid)
    JOIN public.team_members tm ON tm.user_id = x.uid
    WHERE p_team_id IS NULL OR tm.team_id <> p_team_id
  ) THEN
    RAISE EXCEPTION 'One or more selected members already belong to another team. Remove them from that team first.';
  END IF;

  PERFORM set_config('app.audit_skip', 'on', true);

  IF p_leader_id IS NOT NULL THEN
    SELECT coalesce(nullif(full_name, ''), member_id)
    INTO v_leader_label
    FROM public.profiles
    WHERE id = p_leader_id;
  END IF;

  IF p_team_id IS NULL THEN
    INSERT INTO public.teams (
      name, description, leader_id, leader_responsibilities,
      photo_url, photo_path, max_members, is_active
    )
    VALUES (
      v_clean_name,
      trim(coalesce(p_description, '')),
      NULL,
      trim(coalesce(p_leader_responsibilities, '')),
      p_photo_url,
      p_photo_path,
      5,
      true
    )
    RETURNING * INTO v_saved;

    IF v_member_count > 0 THEN
      INSERT INTO public.team_members (team_id, user_id)
      SELECT v_saved.id, x.uid
      FROM unnest(v_unique_ids) AS x(uid)
      ON CONFLICT (team_id, user_id) DO NOTHING;
    END IF;

    IF p_leader_id IS NOT NULL THEN
      UPDATE public.teams
      SET leader_id = p_leader_id, updated_at = now()
      WHERE id = v_saved.id
      RETURNING * INTO v_saved;
    END IF;

    PERFORM public.write_audit_log(
      v_uid,
      'team',
      'Team created',
      'team',
      v_saved.id::text,
      v_saved.name,
      jsonb_build_object(
        'summary',
        format(
          'Created team "%s" with %s member(s)%s.',
          v_saved.name,
          v_member_count,
          CASE WHEN v_leader_label IS NOT NULL THEN format(' and leader %s', v_leader_label) ELSE '' END
        ),
        'member_count', v_member_count
      )
    );

    RETURN v_saved;
  ELSE
    SELECT *
    INTO v_saved
    FROM public.teams
    WHERE id = p_team_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team not found.';
    END IF;

    IF NOT v_saved.is_active AND EXISTS (
      SELECT 1
      FROM unnest(v_unique_ids) AS x(uid)
      WHERE NOT EXISTS (
        SELECT 1 FROM public.team_members tm
        WHERE tm.team_id = p_team_id AND tm.user_id = x.uid
      )
    ) THEN
      RAISE EXCEPTION 'This team is inactive and cannot accept new members.';
    END IF;

    UPDATE public.teams
    SET
      name = v_clean_name,
      description = trim(coalesce(p_description, '')),
      leader_id = NULL,
      leader_responsibilities = trim(coalesce(p_leader_responsibilities, '')),
      photo_url = p_photo_url,
      photo_path = p_photo_path,
      updated_at = now()
    WHERE id = p_team_id;

    DELETE FROM public.team_members
    WHERE team_id = p_team_id
      AND NOT (user_id = ANY(v_unique_ids));

    IF v_member_count > 0 THEN
      INSERT INTO public.team_members (team_id, user_id)
      SELECT p_team_id, x.uid
      FROM unnest(v_unique_ids) AS x(uid)
      ON CONFLICT (team_id, user_id) DO NOTHING;
    END IF;

    UPDATE public.teams
    SET leader_id = p_leader_id, updated_at = now()
    WHERE id = p_team_id
    RETURNING * INTO v_saved;

    PERFORM public.write_audit_log(
      v_uid,
      'team',
      'Team updated',
      'team',
      v_saved.id::text,
      v_saved.name,
      jsonb_build_object(
        'summary',
        format(
          'Updated team "%s" (%s member(s)%s).',
          v_saved.name,
          v_member_count,
          CASE WHEN v_leader_label IS NOT NULL THEN format(', leader: %s', v_leader_label) ELSE ', no leader assigned' END
        ),
        'member_count', v_member_count
      )
    );

    RETURN v_saved;
  END IF;
END;
$function$;

-- Atomic admin delete team RPC (prevents noisy intermediate member removal logs)
CREATE OR REPLACE FUNCTION public.admin_delete_team(p_team_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_team record;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required.';
  END IF;

  SELECT id, name, photo_path
  INTO v_team
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Team not found.';
  END IF;

  PERFORM set_config('app.audit_skip', 'on', true);

  UPDATE public.projects
  SET team_id = NULL, updated_at = now()
  WHERE team_id = p_team_id;

  UPDATE public.teams
  SET leader_id = NULL
  WHERE id = p_team_id;

  DELETE FROM public.team_members WHERE team_id = p_team_id;
  DELETE FROM public.teams WHERE id = p_team_id;

  PERFORM public.write_audit_log(
    v_uid,
    'team',
    'Team deleted',
    'team',
    p_team_id::text,
    v_team.name,
    jsonb_build_object('summary', format('Deleted team "%s".', v_team.name))
  );

  RETURN coalesce(v_team.photo_path, '');
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_delete_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_team(uuid) TO authenticated;
