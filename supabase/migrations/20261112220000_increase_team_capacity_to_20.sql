-- Migration: Increase Maximum Team Members to 20
-- Date: 2026-11-12
-- Author: Kasinath (Team Connect)

-- 1. Update teams table check constraint and default
ALTER TABLE public.teams DROP CONSTRAINT IF EXISTS teams_max_members_check;
ALTER TABLE public.teams ADD CONSTRAINT teams_max_members_check CHECK (max_members >= 1 AND max_members <= 20);
ALTER TABLE public.teams ALTER COLUMN max_members SET DEFAULT 20;

-- 2. Update existing teams from old limit of 5 to new limit of 20
UPDATE public.teams
SET max_members = 20, updated_at = now()
WHERE max_members <= 5;

-- 3. Replace admin_save_team with limit 20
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

  IF v_member_count > 20 THEN
    RAISE EXCEPTION 'A team cannot have more than 20 members, including its leader.';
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
      20,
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
          'Created team "%s" with %s member(s)%s (max 20).',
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
      leader_responsibilities = trim(coalesce(p_leader_responsibilities, '')),
      leader_id = NULL,
      photo_url = coalesce(p_photo_url, photo_url),
      photo_path = coalesce(p_photo_path, photo_path),
      max_members = 20,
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
          'Updated team "%s" (%s/20 members)%s.',
          v_saved.name,
          v_member_count,
          CASE WHEN v_leader_label IS NOT NULL THEN format(' with leader %s', v_leader_label) ELSE '' END
        ),
        'member_count', v_member_count
      )
    );

    RETURN v_saved;
  END IF;
END;
$function$;

-- 4. Replace admin_assign_team_members ensuring max 20 validation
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

  IF v_target_count > v_team.max_members THEN
    RAISE EXCEPTION 'Team "%" allows a maximum of % members.',
      v_team.name, v_team.max_members;
  END IF;

  IF v_target_count > 20 THEN
    RAISE EXCEPTION 'Teams cannot exceed 20 members.';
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
