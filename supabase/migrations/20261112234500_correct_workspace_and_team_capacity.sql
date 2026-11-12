-- Migration: Correct Team and Member Capacity
-- Workspace-wide maximum: 20 approved members.
-- Per-team maximum: 5 members.
-- Target minimum: 4 members per team.
-- Author: Team Connect
-- Date: 2026-11-12

-- 1. Correct teams table check constraint and default to 5
ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS teams_max_members_check;
ALTER TABLE public.teams ADD CONSTRAINT teams_max_members_check CHECK (max_members >= 1 AND max_members <= 5);
ALTER TABLE public.teams ALTER COLUMN max_members SET DEFAULT 5;

-- 2. Update any teams that were set to > 5 back to 5
UPDATE public.teams
SET max_members = 5, updated_at = now()
WHERE max_members > 5 OR max_members IS NULL;

-- 3. Trigger to enforce Workspace-wide maximum of 20 approved members
CREATE OR REPLACE FUNCTION public.enforce_workspace_member_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_approved_count integer;
BEGIN
  -- Only evaluate when inserting an approved profile or when transitioning to 'approved'
  IF (TG_OP = 'INSERT' AND new.approval_status = 'approved') OR
     (TG_OP = 'UPDATE' AND new.approval_status = 'approved' AND (old.approval_status IS DISTINCT FROM 'approved')) THEN

    -- Count existing approved members excluding the row being modified
    SELECT count(*)::integer
    INTO v_approved_count
    FROM public.profiles
    WHERE approval_status = 'approved'
      AND id <> new.id;

    IF v_approved_count >= 20 THEN
      RAISE EXCEPTION 'Workspace capacity limit reached. A maximum of 20 approved members is allowed across the workspace.';
    END IF;
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_workspace_member_capacity_trigger ON public.profiles;
CREATE TRIGGER enforce_workspace_member_capacity_trigger
  BEFORE INSERT OR UPDATE OF approval_status ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_workspace_member_capacity();

-- 4. Trigger to enforce Per-team maximum of 5 members with concurrency row lock
CREATE OR REPLACE FUNCTION public.enforce_team_capacity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_team record;
  v_current_count integer;
BEGIN
  -- Row lock the team record to prevent concurrent over-subscription
  SELECT id, name, max_members, is_active
  INTO v_team
  FROM public.teams
  WHERE id = new.team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target team does not exist.';
  END IF;

  IF NOT v_team.is_active THEN
    RAISE EXCEPTION 'Team "%" is inactive and cannot accept new members.', v_team.name;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.team_members tm
    WHERE tm.team_id = new.team_id
      AND tm.user_id = new.user_id
  ) THEN
    RETURN new;
  END IF;

  SELECT count(*)::integer
  INTO v_current_count
  FROM public.team_members tm
  WHERE tm.team_id = new.team_id;

  IF v_current_count >= least(v_team.max_members, 5) THEN
    RAISE EXCEPTION 'Team "%" has reached maximum capacity (%/% members). Never more than 5 members are allowed per team.',
      v_team.name, v_current_count, least(v_team.max_members, 5);
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_team_capacity_trigger ON public.team_members;
CREATE TRIGGER enforce_team_capacity_trigger
  BEFORE INSERT ON public.team_members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_team_capacity();

-- 5. RPC to get workspace and team capacity overview
CREATE OR REPLACE FUNCTION public.get_workspace_capacity()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_approved_count integer;
  v_pending_count integer;
  v_total_teams integer;
  v_teams_under_target integer;
BEGIN
  SELECT count(*)::integer INTO v_approved_count
  FROM public.profiles
  WHERE approval_status = 'approved';

  SELECT count(*)::integer INTO v_pending_count
  FROM public.profiles
  WHERE approval_status = 'pending';

  SELECT count(*)::integer INTO v_total_teams
  FROM public.teams
  WHERE is_active = true;

  SELECT count(*)::integer INTO v_teams_under_target
  FROM (
    SELECT t.id, count(tm.user_id) AS cnt
    FROM public.teams t
    LEFT JOIN public.team_members tm ON tm.team_id = t.id
    WHERE t.is_active = true
    GROUP BY t.id
    HAVING count(tm.user_id) < 4
  ) sub;

  RETURN jsonb_build_object(
    'approved_members', v_approved_count,
    'pending_members', v_pending_count,
    'max_workspace_capacity', 20,
    'available_workspace_spaces', greatest(0, 20 - v_approved_count),
    'is_workspace_full', (v_approved_count >= 20),
    'total_teams', v_total_teams,
    'teams_under_target', v_teams_under_target,
    'target_min_team_capacity', 4,
    'max_team_capacity', 5
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.get_workspace_capacity() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_workspace_capacity() TO anon, authenticated;

-- 6. RPC: public available teams with target minimum indicator
CREATE OR REPLACE FUNCTION public.get_public_available_teams()
RETURNS TABLE (
  id uuid,
  name text,
  description text,
  photo_url text,
  max_members integer,
  member_count integer,
  available_spaces integer,
  is_full boolean,
  is_under_target boolean,
  target_min_members integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    t.id,
    t.name,
    t.description,
    t.photo_url,
    least(t.max_members, 5) AS max_members,
    count(tm.user_id)::integer AS member_count,
    greatest(0, least(t.max_members, 5) - count(tm.user_id)::integer) AS available_spaces,
    count(tm.user_id)::integer >= least(t.max_members, 5) AS is_full,
    count(tm.user_id)::integer < 4 AS is_under_target,
    4 AS target_min_members
  FROM public.teams t
  LEFT JOIN public.team_members tm ON tm.team_id = t.id
  WHERE t.is_active = true
  GROUP BY t.id, t.name, t.description, t.photo_url, t.max_members
  ORDER BY t.name ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_available_teams() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_available_teams() TO anon, authenticated;

-- 7. Update admin_save_team with maximum 5 members limit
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

  IF length(v_clean_name) < 2 OR length(v_clean_name) > 60 THEN
    RAISE EXCEPTION 'Team name must be between 2 and 60 characters.';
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
    RAISE EXCEPTION 'A team cannot have more than 5 members, including its leader (target is 4 to 5 members).';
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
          'Created team "%s" with %s member(s)%s (capacity: %s/5, target: 4-5).',
          v_saved.name,
          v_member_count,
          CASE WHEN v_leader_label IS NOT NULL THEN format(' and leader %s', v_leader_label) ELSE '' END,
          v_member_count
        ),
        'member_count', v_member_count,
        'max_members', 5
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
      leader_responsibilities = trim(coalesce(p_leader_responsibilities, '')),
      leader_id = NULL,
      photo_url = coalesce(p_photo_url, photo_url),
      photo_path = coalesce(p_photo_path, photo_path),
      max_members = 5,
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

    IF p_leader_id IS NOT NULL THEN
      UPDATE public.teams
      SET leader_id = p_leader_id, updated_at = now()
      WHERE id = p_team_id
      RETURNING * INTO v_saved;
    ELSE
      SELECT * INTO v_saved FROM public.teams WHERE id = p_team_id;
    END IF;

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
          'Updated team "%s" (%s/5 members, target: 4-5)%s.',
          v_saved.name,
          v_member_count,
          CASE WHEN v_leader_label IS NOT NULL THEN format(' with leader %s', v_leader_label) ELSE '' END
        ),
        'member_count', v_member_count,
        'max_members', 5
      )
    );

    RETURN v_saved;
  END IF;
END;
$function$;

-- 8. Update admin_assign_team_members with maximum 5 members validation
CREATE OR REPLACE FUNCTION public.admin_assign_team_members(p_team_id uuid, p_member_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid;
  v_team public.teams;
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

  IF v_target_count > 5 THEN
    RAISE EXCEPTION 'Teams cannot exceed 5 members (target is 4 to 5 members).';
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
    RAISE EXCEPTION 'Only approved members can be assigned to a team.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM unnest(v_unique_ids) AS x(uid)
    JOIN public.team_members tm ON tm.user_id = x.uid
    WHERE tm.team_id <> p_team_id
  ) THEN
    RAISE EXCEPTION 'One or more members already belong to another team. Remove them first.';
  END IF;

  IF NOT v_team.is_active AND EXISTS (
    SELECT 1
    FROM unnest(v_unique_ids) AS x(uid)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.team_members tm
      WHERE tm.team_id = p_team_id AND tm.user_id = x.uid
    )
  ) THEN
    RAISE EXCEPTION 'Cannot add new members to an inactive team.';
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

  SELECT string_agg(coalesce(nullif(p.full_name, ''), p.member_id), ', ' ORDER BY p.member_id)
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
        ELSE format('Updated members on team "%s" (%s/5, target: 4-5): %s.', v_team.name, v_target_count, coalesce(v_member_names, 'Assigned'))
      END,
      'member_count', v_target_count,
      'max_members', 5
    )
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'member_count', v_target_count,
    'max_members', 5
  );
END;
$function$;

-- 9. Update member_join_team to enforce max 5 with row lock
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

  IF v_count >= least(v_team.max_members, 5) THEN
    RAISE EXCEPTION 'Team "%" is full (%/5 members). Maximum 5 members per team reached.',
      v_team.name, v_count;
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
    jsonb_build_object('summary', format('Joined team "%s" (%s/5 members, target: 4-5).', v_team.name, v_count + 1))
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'team_name', v_team.name,
    'member_count', v_count + 1,
    'max_members', 5
  );
END;
$function$;

-- 10. Update signup_assign_member_to_team to enforce max 5
CREATE OR REPLACE FUNCTION public.signup_assign_member_to_team(p_team_id uuid, p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_team record;
  v_count integer;
BEGIN
  SELECT id, name, max_members, is_active
  INTO v_team
  FROM public.teams
  WHERE id = p_team_id
  FOR UPDATE;

  IF NOT FOUND OR NOT v_team.is_active THEN
    RAISE EXCEPTION 'Selected team is not available.';
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.team_members
  WHERE team_id = p_team_id;

  IF v_count >= least(v_team.max_members, 5) THEN
    RAISE EXCEPTION 'Team "%" is full (%/5 members). Maximum 5 members per team reached.',
      v_team.name, v_count;
  END IF;

  INSERT INTO public.team_members (team_id, user_id)
  VALUES (p_team_id, p_user_id)
  ON CONFLICT (team_id, user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'team_name', v_team.name,
    'member_count', v_count + 1,
    'max_members', 5
  );
END;
$function$;
