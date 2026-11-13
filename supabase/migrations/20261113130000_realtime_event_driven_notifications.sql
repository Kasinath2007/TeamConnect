-- ============================================================================
-- Migration: 20261113130000_realtime_event_driven_notifications.sql
-- Description: Event-driven real-time in-app notifications for meetings, events,
--              chats, and team updates.
-- ============================================================================

-- 1. Helper function to safely insert an in-app notification without duplicates
CREATE OR REPLACE FUNCTION public.fn_create_in_app_notification(
  p_user_id uuid,
  p_actor_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_link_path text DEFAULT NULL,
  p_reference_id text DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_notif_id uuid;
BEGIN
  -- Do not notify a user of their own action
  IF p_user_id = p_actor_id THEN
    RETURN NULL;
  END IF;

  -- Ensure deduplication if reference_id is provided
  IF p_reference_id IS NOT NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.in_app_notifications
      WHERE user_id = p_user_id AND kind = p_kind AND reference_id = p_reference_id
    ) THEN
      RETURN NULL;
    END IF;
  END IF;

  INSERT INTO public.in_app_notifications (
    user_id,
    actor_id,
    kind,
    title,
    body,
    link_path,
    reference_id,
    metadata,
    is_read,
    created_at
  ) VALUES (
    p_user_id,
    p_actor_id,
    p_kind,
    p_title,
    p_body,
    p_link_path,
    p_reference_id,
    p_metadata,
    false,
    now()
  )
  RETURNING id INTO v_notif_id;

  RETURN v_notif_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.fn_create_in_app_notification TO authenticated, service_role;

-- 2. Trigger on meeting_invitations (Meeting Invitation Event)
CREATE OR REPLACE FUNCTION public.fn_trg_meeting_invitation_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_meeting record;
  v_host_name text;
BEGIN
  SELECT id, title, room_name, host_id INTO v_meeting
  FROM public.meetings
  WHERE id = NEW.meeting_id;

  IF FOUND THEN
    SELECT COALESCE(full_name, display_name, member_id, 'Team Host') INTO v_host_name
    FROM public.profiles
    WHERE id = v_meeting.host_id;

    PERFORM public.fn_create_in_app_notification(
      p_user_id := NEW.invitee_id,
      p_actor_id := v_meeting.host_id,
      p_kind := 'meeting',
      p_title := 'Meeting Invitation',
      p_body := format('%s invited you to join "%s"', COALESCE(v_host_name, 'Host'), v_meeting.title),
      p_link_path := '/meetings?room=' || v_meeting.room_name,
      p_reference_id := 'meeting_inv:' || NEW.id::text,
      p_metadata := jsonb_build_object('meeting_id', v_meeting.id, 'room_name', v_meeting.room_name)
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_meeting_invitation_notify ON public.meeting_invitations;
CREATE TRIGGER trg_meeting_invitation_notify
AFTER INSERT ON public.meeting_invitations
FOR EACH ROW
EXECUTE FUNCTION public.fn_trg_meeting_invitation_notify();

-- 3. Trigger on meetings (Status Cancelled Notification)
CREATE OR REPLACE FUNCTION public.fn_trg_meeting_status_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_invitee record;
BEGIN
  IF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    -- Notify all invited participants
    FOR v_invitee IN
      SELECT DISTINCT invitee_id
      FROM public.meeting_invitations
      WHERE meeting_id = NEW.id AND invitee_id <> NEW.host_id
    LOOP
      PERFORM public.fn_create_in_app_notification(
        p_user_id := v_invitee.invitee_id,
        p_actor_id := NEW.host_id,
        p_kind := 'meeting',
        p_title := 'Meeting Cancelled',
        p_body := format('The meeting "%s" was cancelled by the host.', NEW.title),
        p_link_path := '/meetings',
        p_reference_id := 'meeting_cancelled:' || NEW.id::text,
        p_metadata := jsonb_build_object('meeting_id', NEW.id)
      );
    END LOOP;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_meeting_status_notify ON public.meetings;
CREATE TRIGGER trg_meeting_status_notify
AFTER UPDATE OF status ON public.meetings
FOR EACH ROW
EXECUTE FUNCTION public.fn_trg_meeting_status_notify();

-- 4. Trigger on private_messages (Private DM Notification)
CREATE OR REPLACE FUNCTION public.fn_trg_private_message_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sender_name text;
  v_preview text;
BEGIN
  SELECT COALESCE(full_name, display_name, member_id, 'Member') INTO v_sender_name
  FROM public.profiles
  WHERE id = NEW.sender_id;

  v_preview := substring(NEW.content from 1 for 90);
  IF length(NEW.content) > 90 THEN
    v_preview := v_preview || '...';
  END IF;

  PERFORM public.fn_create_in_app_notification(
    p_user_id := NEW.recipient_id,
    p_actor_id := NEW.sender_id,
    p_kind := 'private_chat',
    p_title := 'New message from ' || COALESCE(v_sender_name, 'Member'),
    p_body := v_preview,
    p_link_path := '/chat?tab=dm&dm=' || NEW.sender_id::text,
    p_reference_id := 'pm:' || NEW.id::text,
    p_metadata := jsonb_build_object('sender_id', NEW.sender_id)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_private_message_notify ON public.private_messages;
CREATE TRIGGER trg_private_message_notify
AFTER INSERT ON public.private_messages
FOR EACH ROW
EXECUTE FUNCTION public.fn_trg_private_message_notify();

-- 5. Trigger on events (New Event Notification for Workspace)
CREATE OR REPLACE FUNCTION public.fn_trg_event_created_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_member record;
  v_creator_name text;
BEGIN
  SELECT COALESCE(full_name, display_name, 'Team Admin') INTO v_creator_name
  FROM public.profiles
  WHERE id = NEW.created_by;

  -- Notify approved active members
  FOR v_member IN
    SELECT id FROM public.profiles
    WHERE approval_status = 'approved' AND id <> NEW.created_by
  LOOP
    PERFORM public.fn_create_in_app_notification(
      p_user_id := v_member.id,
      p_actor_id := NEW.created_by,
      p_kind := 'event',
      p_title := 'New Event: ' || NEW.title,
      p_body := COALESCE(substring(NEW.description from 1 for 100), 'A new workspace event has been scheduled.'),
      p_link_path := '/events',
      p_reference_id := 'event:' || NEW.id::text,
      p_metadata := jsonb_build_object('event_id', NEW.id)
    );
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_event_created_notify ON public.events;
CREATE TRIGGER trg_event_created_notify
AFTER INSERT ON public.events
FOR EACH ROW
EXECUTE FUNCTION public.fn_trg_event_created_notify();

-- 6. Trigger on team assignment updates (team_members)
CREATE OR REPLACE FUNCTION public.fn_trg_team_assignment_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team_name text;
BEGIN
  SELECT name INTO v_team_name FROM public.teams WHERE id = NEW.team_id;

  PERFORM public.fn_create_in_app_notification(
    p_user_id := NEW.user_id,
    p_actor_id := NULL,
    p_kind := 'team_update',
    p_title := 'Team Assignment Updated',
    p_body := format('You have been assigned to team "%s".', COALESCE(v_team_name, 'Assigned Team')),
    p_link_path := '/teams/' || NEW.team_id::text,
    p_reference_id := 'team_assign:' || NEW.id::text,
    p_metadata := jsonb_build_object('team_id', NEW.team_id)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_team_assignment_notify ON public.team_members;
CREATE TRIGGER trg_team_assignment_notify
AFTER INSERT OR UPDATE OF team_id ON public.team_members
FOR EACH ROW
EXECUTE FUNCTION public.fn_trg_team_assignment_notify();

-- 7. Ensure in_app_notifications is enabled in Supabase Realtime publication
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables 
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'in_app_notifications'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.in_app_notifications;
  END IF;
END $$;
