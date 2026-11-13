-- Migration: Fix infinite recursion in meetings RLS policies
-- Root Cause:
-- Circular dependency between meetings_select_policy and meeting_invitations_select.
-- meetings_select_policy queried meeting_invitations via a subquery, while
-- meeting_invitations_select queried meetings via an EXISTS subquery, triggering
-- recursive RLS evaluation on meetings.
--
-- Solution:
-- 1. Create SECURITY DEFINER helper functions (is_meeting_host, is_meeting_invited, is_meeting_participant)
--    with fixed search_path = '' to safely query the respective relations without triggering RLS evaluation loops.
-- 2. Grant table-level CRUD permissions on meeting tables to authenticated role.
-- 3. Refactor policies on meetings, meeting_invitations, and meeting_participants to use the helpers.

-- 1. Helper functions
CREATE OR REPLACE FUNCTION public.is_meeting_host(p_meeting_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings
    WHERE id = p_meeting_id
      AND host_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_meeting_invited(p_meeting_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meeting_invitations
    WHERE meeting_id = p_meeting_id
      AND user_id = (SELECT auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION public.is_meeting_participant(p_meeting_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meeting_participants
    WHERE meeting_id = p_meeting_id
      AND user_id = (SELECT auth.uid())
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_meeting_host(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_meeting_invited(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_meeting_participant(uuid) TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.is_meeting_host(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.is_meeting_invited(uuid) FROM public;
REVOKE EXECUTE ON FUNCTION public.is_meeting_participant(uuid) FROM public;

-- 2. Grant table privileges to authenticated and service_role
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meetings TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meeting_invitations TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meeting_participants TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.meeting_messages TO authenticated, service_role;

-- 3. Refactor policies to eliminate circular recursion
ALTER POLICY meetings_select_policy ON public.meetings
USING (
  (host_id = (SELECT auth.uid()))
  OR (scope = 'workspace')
  OR public.has_role((SELECT auth.uid()), 'admin')
  OR public.is_meeting_invited(id)
  OR public.is_meeting_participant(id)
  OR (
    (scope = 'team')
    AND (team_id IS NOT NULL)
    AND (EXISTS (
      SELECT 1 FROM public.team_members
      WHERE team_members.team_id = meetings.team_id
        AND team_members.user_id = (SELECT auth.uid())
    ))
  )
);

ALTER POLICY meeting_invitations_select ON public.meeting_invitations
USING (
  (user_id = (SELECT auth.uid()))
  OR (invited_by = (SELECT auth.uid()))
  OR public.is_meeting_host(meeting_id)
  OR public.has_role((SELECT auth.uid()), 'admin')
);

ALTER POLICY meeting_invitations_insert ON public.meeting_invitations
WITH CHECK (
  (invited_by = (SELECT auth.uid()))
  OR public.is_meeting_host(meeting_id)
  OR public.has_role((SELECT auth.uid()), 'admin')
);

ALTER POLICY meeting_invitations_update ON public.meeting_invitations
USING (
  (user_id = (SELECT auth.uid()))
  OR public.is_meeting_host(meeting_id)
  OR public.has_role((SELECT auth.uid()), 'admin')
);

ALTER POLICY meeting_invitations_delete ON public.meeting_invitations
USING (
  (user_id = (SELECT auth.uid()))
  OR public.is_meeting_host(meeting_id)
  OR public.has_role((SELECT auth.uid()), 'admin')
);

ALTER POLICY meeting_participants_update ON public.meeting_participants
USING (
  (user_id = (SELECT auth.uid()))
  OR public.is_meeting_host(meeting_id)
  OR public.has_role((SELECT auth.uid()), 'admin')
);
