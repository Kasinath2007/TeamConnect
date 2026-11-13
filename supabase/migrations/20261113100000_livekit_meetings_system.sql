-- 20261113100000_livekit_meetings_system.sql
-- LiveKit video meetings schema, invitations, participants, messages and RLS

CREATE TABLE IF NOT EXISTS public.meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_name text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  host_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'ended', 'cancelled')),
  scheduled_start timestamptz NOT NULL DEFAULT now(),
  duration_minutes integer DEFAULT 45,
  is_instant boolean DEFAULT false,
  is_locked boolean DEFAULT false,
  waiting_room_enabled boolean DEFAULT false,
  scope text NOT NULL DEFAULT 'workspace' CHECK (scope IN ('workspace', 'team', 'invited_only')),
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.meeting_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'accepted', 'declined', 'waiting', 'admitted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_meeting_invitation UNIQUE(meeting_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.meeting_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'participant' CHECK (role IN ('host', 'co-host', 'participant')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  duration_seconds integer DEFAULT 0,
  CONSTRAINT uq_meeting_participant UNIQUE(meeting_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.meeting_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_messages ENABLE ROW LEVEL SECURITY;

-- Meetings RLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meetings'::regclass AND polname = 'meetings_select_policy') THEN
    CREATE POLICY meetings_select_policy ON public.meetings
      FOR SELECT
      TO authenticated
      USING (
        host_id = auth.uid()
        OR scope = 'workspace'
        OR public.has_role(auth.uid(), 'admin')
        OR EXISTS (
          SELECT 1 FROM public.meeting_invitations
          WHERE meeting_id = meetings.id AND user_id = auth.uid()
        )
        OR (
          scope = 'team' AND EXISTS (
            SELECT 1 FROM public.team_members
            WHERE team_id = meetings.team_id AND user_id = auth.uid()
          )
        )
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meetings'::regclass AND polname = 'meetings_insert_policy') THEN
    CREATE POLICY meetings_insert_policy ON public.meetings
      FOR INSERT
      TO authenticated
      WITH CHECK (
        host_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meetings'::regclass AND polname = 'meetings_update_policy') THEN
    CREATE POLICY meetings_update_policy ON public.meetings
      FOR UPDATE
      TO authenticated
      USING (
        host_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin')
      )
      WITH CHECK (
        host_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meetings'::regclass AND polname = 'meetings_delete_policy') THEN
    CREATE POLICY meetings_delete_policy ON public.meetings
      FOR DELETE
      TO authenticated
      USING (
        host_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;
END $$;

-- Meeting invitations RLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_invitations'::regclass AND polname = 'meeting_invitations_select') THEN
    CREATE POLICY meeting_invitations_select ON public.meeting_invitations
      FOR SELECT TO authenticated
      USING (
        user_id = auth.uid()
        OR invited_by = auth.uid()
        OR EXISTS (SELECT 1 FROM public.meetings WHERE id = meeting_id AND host_id = auth.uid())
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_invitations'::regclass AND polname = 'meeting_invitations_insert') THEN
    CREATE POLICY meeting_invitations_insert ON public.meeting_invitations
      FOR INSERT TO authenticated
      WITH CHECK (
        invited_by = auth.uid()
        OR EXISTS (SELECT 1 FROM public.meetings WHERE id = meeting_id AND host_id = auth.uid())
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_invitations'::regclass AND polname = 'meeting_invitations_update') THEN
    CREATE POLICY meeting_invitations_update ON public.meeting_invitations
      FOR UPDATE TO authenticated
      USING (
        user_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.meetings WHERE id = meeting_id AND host_id = auth.uid())
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_invitations'::regclass AND polname = 'meeting_invitations_delete') THEN
    CREATE POLICY meeting_invitations_delete ON public.meeting_invitations
      FOR DELETE TO authenticated
      USING (
        user_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.meetings WHERE id = meeting_id AND host_id = auth.uid())
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;
END $$;

-- Meeting participants RLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_participants'::regclass AND polname = 'meeting_participants_select') THEN
    CREATE POLICY meeting_participants_select ON public.meeting_participants
      FOR SELECT TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_participants'::regclass AND polname = 'meeting_participants_insert') THEN
    CREATE POLICY meeting_participants_insert ON public.meeting_participants
      FOR INSERT TO authenticated
      WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_participants'::regclass AND polname = 'meeting_participants_update') THEN
    CREATE POLICY meeting_participants_update ON public.meeting_participants
      FOR UPDATE TO authenticated
      USING (
        user_id = auth.uid()
        OR EXISTS (SELECT 1 FROM public.meetings WHERE id = meeting_id AND host_id = auth.uid())
        OR public.has_role(auth.uid(), 'admin')
      );
  END IF;
END $$;

-- Meeting messages RLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_messages'::regclass AND polname = 'meeting_messages_select') THEN
    CREATE POLICY meeting_messages_select ON public.meeting_messages
      FOR SELECT TO authenticated
      USING (true);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = 'public.meeting_messages'::regclass AND polname = 'meeting_messages_insert') THEN
    CREATE POLICY meeting_messages_insert ON public.meeting_messages
      FOR INSERT TO authenticated
      WITH CHECK (sender_id = auth.uid());
  END IF;
END $$;

-- Add to Realtime Publication
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.meetings;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.meeting_invitations;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.meeting_participants;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.meeting_messages;
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
