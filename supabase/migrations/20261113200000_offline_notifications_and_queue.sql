-- ============================================================================
-- Migration: 20261113200000_offline_notifications_and_queue.sql
-- Description: Offline notification delivery, deduplication, and triggers
--              for meetings, events, private/group messages, and team updates.
-- ============================================================================

-- 1. Neutralize old duplicate triggers
CREATE OR REPLACE FUNCTION public.fn_trg_event_created_notify()
RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;

CREATE OR REPLACE FUNCTION public.fn_trg_meeting_invitation_notify()
RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;

CREATE OR REPLACE FUNCTION public.fn_trg_meeting_status_notify()
RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;

CREATE OR REPLACE FUNCTION public.fn_trg_private_message_notify()
RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;

-- 2. Enhanced Private Message Notification Trigger
CREATE OR REPLACE FUNCTION public.trg_notify_private_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sender_name text;
  v_sender_member_id text;
BEGIN
  SELECT COALESCE(NULLIF(full_name, ''), NULLIF(display_name, ''), member_id, 'Member'), member_id
  INTO v_sender_name, v_sender_member_id
  FROM public.profiles
  WHERE id = NEW.sender_id;

  INSERT INTO public.in_app_notifications (
    user_id,
    kind,
    title,
    body,
    link_path,
    reference_id,
    actor_id,
    metadata,
    created_at
  ) VALUES (
    NEW.recipient_id,
    'private_chat',
    'New Private Message',
    COALESCE(v_sender_name, 'Member') || ': ' || substring(NEW.content from 1 for 100),
    '/chat?tab=dm&partner=' || NEW.sender_id::text,
    'pm:' || NEW.id::text,
    NEW.sender_id,
    jsonb_build_object(
      'sender_id', NEW.sender_id,
      'sender_name', v_sender_name,
      'sender_member_id', v_sender_member_id,
      'message_id', NEW.id
    ),
    NEW.created_at
  )
  ON CONFLICT (user_id, kind, reference_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 3. Enhanced Group Message Notification Trigger
CREATE OR REPLACE FUNCTION public.trg_notify_group_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_sender_name text;
  v_sender_member_id text;
  v_recipients uuid[];
BEGIN
  SELECT COALESCE(NULLIF(full_name, ''), NULLIF(display_name, ''), member_id, 'Member'), member_id
  INTO v_sender_name, v_sender_member_id
  FROM public.profiles
  WHERE id = NEW.sender_id;

  SELECT array_agg(id) INTO v_recipients
  FROM public.profiles
  WHERE approval_status = 'approved'
    AND id <> NEW.sender_id;

  IF v_recipients IS NOT NULL AND array_length(v_recipients, 1) > 0 THEN
    INSERT INTO public.in_app_notifications (
      user_id,
      kind,
      title,
      body,
      link_path,
      reference_id,
      actor_id,
      metadata,
      created_at
    )
    SELECT
      u,
      'group_chat',
      'New Group Message',
      COALESCE(v_sender_name, 'Member') || ': ' || substring(NEW.content from 1 for 100),
      '/chat',
      'gm:' || NEW.id::text || ':' || u::text,
      NEW.sender_id,
      jsonb_build_object(
        'sender_id', NEW.sender_id,
        'sender_name', v_sender_name,
        'sender_member_id', v_sender_member_id,
        'message_id', NEW.id
      ),
      NEW.created_at
    FROM unnest(v_recipients) AS u
    ON CONFLICT (user_id, kind, reference_id) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Enhanced Meeting Status & Reschedule Trigger
CREATE OR REPLACE FUNCTION public.trg_notify_meeting_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_recipients uuid[];
  v_title text;
  v_body text;
  v_host_name text;
  v_time_str text;
BEGIN
  IF NEW.status = OLD.status AND NEW.scheduled_start IS NOT DISTINCT FROM OLD.scheduled_start THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(full_name, ''), NULLIF(display_name, ''), member_id, 'Host')
  INTO v_host_name
  FROM public.profiles
  WHERE id = NEW.host_id;

  SELECT array_agg(user_id) INTO v_recipients
  FROM public.meeting_invitations
  WHERE meeting_id = NEW.id
    AND user_id <> NEW.host_id;

  IF v_recipients IS NULL OR array_length(v_recipients, 1) = 0 THEN
    RETURN NEW;
  END IF;

  IF NEW.status = 'live' AND OLD.status <> 'live' THEN
    v_title := 'Meeting Started: ' || NEW.title;
    v_body := 'The video meeting "' || NEW.title || '" has started. Click to join.';
  ELSIF NEW.status = 'cancelled' AND OLD.status <> 'cancelled' THEN
    v_title := 'Meeting Cancelled: ' || NEW.title;
    v_body := 'The meeting "' || NEW.title || '" was cancelled by ' || v_host_name || '.';
  ELSIF NEW.scheduled_start IS DISTINCT FROM OLD.scheduled_start AND NEW.status <> 'cancelled' THEN
    v_time_str := to_char(NEW.scheduled_start, 'Mon DD, YYYY at HH24:MI');
    v_title := 'Meeting Rescheduled: ' || NEW.title;
    v_body := format('The meeting "%s" has been rescheduled to %s.', NEW.title, COALESCE(v_time_str, 'a new time'));
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO public.in_app_notifications (
    user_id,
    kind,
    title,
    body,
    link_path,
    reference_id,
    actor_id,
    metadata,
    created_at
  )
  SELECT
    u,
    'meeting',
    v_title,
    v_body,
    '/meetings?room=' || NEW.room_name,
    'meet-st:' || NEW.id::text || ':' || NEW.status || ':' || extract(epoch from now())::bigint || ':' || u::text,
    NEW.host_id,
    jsonb_build_object(
      'meeting_id', NEW.id,
      'room_name', NEW.room_name,
      'status', NEW.status,
      'scheduled_start', NEW.scheduled_start
    ),
    now()
  FROM unnest(v_recipients) AS u
  ON CONFLICT (user_id, kind, reference_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 5. Enhanced Team Assignment Trigger
CREATE OR REPLACE FUNCTION public.fn_trg_team_assignment_notify()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_team_name text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.team_id IS NOT DISTINCT FROM OLD.team_id THEN
    RETURN NEW;
  END IF;

  SELECT name INTO v_team_name FROM public.teams WHERE id = NEW.team_id;

  INSERT INTO public.in_app_notifications (
    user_id,
    kind,
    title,
    body,
    link_path,
    reference_id,
    actor_id,
    metadata,
    created_at
  ) VALUES (
    NEW.user_id,
    'team_update',
    'Team Assignment Updated',
    'You have been assigned to ' || COALESCE(v_team_name, 'a team') || '.',
    '/teams/' || NEW.team_id::text,
    'team_assign:' || NEW.team_id::text || ':' || NEW.user_id::text || ':' || extract(epoch from now())::bigint,
    auth.uid(),
    jsonb_build_object('team_id', NEW.team_id, 'team_name', v_team_name),
    now()
  )
  ON CONFLICT (user_id, kind, reference_id) DO NOTHING;

  RETURN NEW;
END;
$$;
