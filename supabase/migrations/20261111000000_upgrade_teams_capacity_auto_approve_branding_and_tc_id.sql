-- 1. Teams columns: photo, max_members (cap 5), is_active
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS photo_path text,
  ADD COLUMN IF NOT EXISTS max_members integer NOT NULL DEFAULT 5,
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.teams'::regclass
      AND conname = 'teams_max_members_check'
  ) THEN
    ALTER TABLE public.teams
      ADD CONSTRAINT teams_max_members_check CHECK (max_members >= 1 AND max_members <= 5);
  END IF;
END $$;

-- 2. Website branding app_settings seed & RLS
INSERT INTO public.app_settings (key, value)
VALUES (
  'website_branding',
  '{"logo_url": null, "logo_path": null, "logo_size": 40, "updated_at": null}'::jsonb
)
ON CONFLICT (key) DO NOTHING;

DROP POLICY IF EXISTS "Public can view login appearance setting" ON public.app_settings;
DROP POLICY IF EXISTS "Public can view login and branding settings" ON public.app_settings;

CREATE POLICY "Public can view login and branding settings"
  ON public.app_settings
  FOR SELECT
  TO anon, authenticated
  USING (key IN ('login_appearance', 'website_branding'));

-- 3. Auto-approve new members and enforce TC + numeric suffix Member ID
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  chosen_member_id text;
  parsed_skills text[];
BEGIN
  chosen_member_id := upper(trim(coalesce(new.raw_user_meta_data ->> 'member_id', '')));

  IF chosen_member_id !~ '^TC[0-9]{1,18}$' THEN
    RAISE EXCEPTION 'Member ID must start with TC followed by numbers (e.g., TC001).';
  END IF;

  SELECT coalesce(array_agg(elem), '{}'::text[])
  INTO parsed_skills
  FROM jsonb_array_elements_text(
    CASE
      WHEN jsonb_typeof(new.raw_user_meta_data -> 'skills') = 'array'
        THEN new.raw_user_meta_data -> 'skills'
      ELSE '[]'::jsonb
    END
  ) AS elem;

  INSERT INTO public.profiles (
    id,
    member_id,
    full_name,
    department,
    job_title,
    skills,
    bio,
    approval_status
  )
  VALUES (
    new.id,
    chosen_member_id,
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'department', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'job_title', '')), ''),
    parsed_skills,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'bio', '')), ''),
    'approved'
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (new.id, 'member');

  RETURN new;
END;
$function$;

CREATE OR REPLACE FUNCTION public.validate_member_id_on_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  new.member_id := upper(trim(coalesce(new.member_id, '')));

  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND new.member_id IS DISTINCT FROM old.member_id) THEN
    IF new.member_id !~ '^TC[0-9]{1,18}$' THEN
      RAISE EXCEPTION 'Member ID must start with TC followed by numbers (e.g., TC001, TC002).';
    END IF;
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS validate_member_id_on_write_trigger ON public.profiles;
CREATE TRIGGER validate_member_id_on_write_trigger
  BEFORE INSERT OR UPDATE OF member_id ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_member_id_on_write();

-- 4. Team leader membership verification & concurrency-safe max capacity triggers
DROP TRIGGER IF EXISTS ensure_team_leader_is_member_trigger ON public.teams;

CREATE OR REPLACE FUNCTION public.verify_team_leader_is_member()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
BEGIN
  IF new.leader_id IS NOT NULL THEN
    IF TG_OP = 'INSERT' THEN
      RAISE EXCEPTION 'Assign team members before appointing a team leader.';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.team_members tm
      WHERE tm.team_id = new.id
        AND tm.user_id = new.leader_id
    ) THEN
      RAISE EXCEPTION 'Selected team leader must already be an assigned member of this team.';
    END IF;
  END IF;
  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS verify_team_leader_is_member_trigger ON public.teams;
CREATE TRIGGER verify_team_leader_is_member_trigger
  BEFORE INSERT OR UPDATE OF leader_id ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.verify_team_leader_is_member();

CREATE OR REPLACE FUNCTION public.enforce_team_capacity()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v_team record;
  v_current_count integer;
BEGIN
  SELECT id, name, max_members, is_active
  INTO v_team
  FROM public.teams
  WHERE id = new.team_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected team does not exist.';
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

  IF v_current_count >= v_team.max_members THEN
    RAISE EXCEPTION 'Team "%" is full (%/% members). Maximum capacity reached.', v_team.name, v_current_count, v_team.max_members;
  END IF;

  RETURN new;
END;
$function$;

DROP TRIGGER IF EXISTS enforce_team_capacity_trigger ON public.team_members;
CREATE TRIGGER enforce_team_capacity_trigger
  BEFORE INSERT ON public.team_members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_team_capacity();

-- 5. Public active team summary for registration & member selection
CREATE OR REPLACE FUNCTION public.get_public_available_teams()
RETURNS TABLE (
  id uuid,
  name text,
  description text,
  photo_url text,
  max_members integer,
  member_count integer,
  available_spaces integer,
  is_full boolean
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
    t.max_members,
    count(tm.user_id)::integer AS member_count,
    greatest(0, t.max_members - count(tm.user_id)::integer) AS available_spaces,
    count(tm.user_id)::integer >= t.max_members AS is_full
  FROM public.teams t
  LEFT JOIN public.team_members tm ON tm.team_id = t.id
  WHERE t.is_active = true
  GROUP BY t.id, t.name, t.description, t.photo_url, t.max_members
  ORDER BY t.name ASC;
$function$;

REVOKE ALL ON FUNCTION public.get_public_available_teams() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_available_teams() TO anon, authenticated;

-- 6. Member self-join RPC (concurrency-safe with FOR UPDATE row lock)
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

  SELECT approval_status INTO v_status
  FROM public.profiles
  WHERE id = v_uid;

  IF v_status IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'Your account must be active and approved to join a team.';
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

  IF NOT FOUND OR NOT v_team.is_active THEN
    RAISE EXCEPTION 'Selected team is not available.';
  END IF;

  SELECT count(*)::integer INTO v_count
  FROM public.team_members
  WHERE team_id = p_team_id;

  IF v_count >= v_team.max_members THEN
    RAISE EXCEPTION 'Team "%" is full (%/% members).', v_team.name, v_count, v_team.max_members;
  END IF;

  INSERT INTO public.team_members (team_id, user_id)
  VALUES (p_team_id, v_uid)
  ON CONFLICT (team_id, user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'team_name', v_team.name,
    'member_count', v_count + 1,
    'max_members', v_team.max_members
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.member_join_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.member_join_team(uuid) TO authenticated;

-- 7. Service-role signup team assignment RPC (concurrency-safe)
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

  IF v_count >= v_team.max_members THEN
    RAISE EXCEPTION 'Team "%" is full (%/% members).', v_team.name, v_count, v_team.max_members;
  END IF;

  INSERT INTO public.team_members (team_id, user_id)
  VALUES (p_team_id, p_user_id)
  ON CONFLICT (team_id, user_id) DO NOTHING;

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'team_name', v_team.name,
    'member_count', v_count + 1,
    'max_members', v_team.max_members
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.signup_assign_member_to_team(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.signup_assign_member_to_team(uuid, uuid) TO service_role;

-- 8. Admin atomic member assignment RPC (Assign Members button)
CREATE OR REPLACE FUNCTION public.admin_assign_team_members(
  p_team_id uuid,
  p_member_ids uuid[]
)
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

  SELECT coalesce(array_agg(DISTINCT u), '{}'::uuid[])
  INTO v_unique_ids
  FROM unnest(coalesce(p_member_ids, '{}'::uuid[])) AS u
  WHERE u IS NOT NULL;

  v_target_count := coalesce(array_length(v_unique_ids, 1), 0);

  IF v_target_count > v_team.max_members THEN
    RAISE EXCEPTION 'Cannot assign % members. Team "%" allows a maximum of % members.', v_target_count, v_team.name, v_team.max_members;
  END IF;

  IF v_team.leader_id IS NOT NULL AND NOT (v_team.leader_id = ANY(v_unique_ids)) THEN
    RAISE EXCEPTION 'Cannot remove the active team leader from team members. Reassign or remove the team leader first.';
  END IF;

  DELETE FROM public.team_members
  WHERE team_id = p_team_id
    AND NOT (user_id = ANY(v_unique_ids));

  IF v_target_count > 0 THEN
    INSERT INTO public.team_members (team_id, user_id)
    SELECT p_team_id, uid
    FROM unnest(v_unique_ids) AS uid
    ON CONFLICT (team_id, user_id) DO NOTHING;
  END IF;

  INSERT INTO public.activity_logs (user_id, action, details)
  VALUES (
    v_uid,
    format('Assigned %s member(s) to team "%s"', v_target_count, v_team.name),
    jsonb_build_object('team_id', p_team_id, 'member_count', v_target_count)
  );

  RETURN jsonb_build_object(
    'team_id', p_team_id,
    'member_count', v_target_count,
    'max_members', v_team.max_members
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_assign_team_members(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_assign_team_members(uuid, uuid[]) TO authenticated;

-- 9. Admin atomic create/update team RPC
CREATE OR REPLACE FUNCTION public.admin_save_team(
  p_team_id uuid,
  p_name text,
  p_description text,
  p_leader_id uuid,
  p_leader_responsibilities text,
  p_member_ids uuid[],
  p_photo_url text DEFAULT NULL,
  p_photo_path text DEFAULT NULL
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
  v_saved public.teams;
  v_clean_name text;
BEGIN
  v_uid := auth.uid();
  IF v_uid IS NULL OR NOT public.has_role(v_uid, 'admin') THEN
    RAISE EXCEPTION 'Administrator privileges required.';
  END IF;

  v_clean_name := trim(coalesce(p_name, ''));
  IF v_clean_name = '' THEN
    RAISE EXCEPTION 'Team name is required.';
  END IF;

  SELECT coalesce(array_agg(DISTINCT u), '{}'::uuid[])
  INTO v_unique_ids
  FROM unnest(coalesce(p_member_ids, '{}'::uuid[])) AS u
  WHERE u IS NOT NULL;

  IF p_leader_id IS NOT NULL AND NOT (p_leader_id = ANY(v_unique_ids)) THEN
    RAISE EXCEPTION 'Selected team leader must be an assigned member of this team (maximum 5 members total).';
  END IF;

  v_member_count := coalesce(array_length(v_unique_ids, 1), 0);
  IF v_member_count > 5 THEN
    RAISE EXCEPTION 'A team cannot have more than 5 members (including the team leader).';
  END IF;

  IF p_team_id IS NULL THEN
    INSERT INTO public.teams (
      name,
      description,
      leader_id,
      leader_responsibilities,
      photo_url,
      photo_path,
      max_members,
      is_active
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
      SELECT v_saved.id, uid
      FROM unnest(v_unique_ids) AS uid
      ON CONFLICT (team_id, user_id) DO NOTHING;
    END IF;

    IF p_leader_id IS NOT NULL THEN
      UPDATE public.teams
      SET leader_id = p_leader_id, updated_at = now()
      WHERE id = v_saved.id
      RETURNING * INTO v_saved;
    END IF;

    INSERT INTO public.activity_logs (user_id, action, details)
    VALUES (v_uid, format('Created team "%s"', v_saved.name), jsonb_build_object('team_id', v_saved.id));

    RETURN v_saved;
  ELSE
    SELECT * INTO v_saved
    FROM public.teams
    WHERE id = p_team_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Team not found.';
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
      SELECT p_team_id, uid
      FROM unnest(v_unique_ids) AS uid
      ON CONFLICT (team_id, user_id) DO NOTHING;
    END IF;

    UPDATE public.teams
    SET leader_id = p_leader_id, updated_at = now()
    WHERE id = p_team_id
    RETURNING * INTO v_saved;

    INSERT INTO public.activity_logs (user_id, action, details)
    VALUES (v_uid, format('Updated team "%s"', v_saved.name), jsonb_build_object('team_id', v_saved.id));

    RETURN v_saved;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_save_team(uuid, text, text, uuid, text, uuid[], text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_save_team(uuid, text, text, uuid, text, uuid[], text, text) TO authenticated;
