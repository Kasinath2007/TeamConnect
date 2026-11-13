-- 20261113093000_unified_notification_system.sql
-- Unified notification system for Video Meetings, Events, Chats and Team Updates

ALTER TABLE public.in_app_notifications DROP CONSTRAINT IF EXISTS in_app_notifications_kind_check;

ALTER TABLE public.in_app_notifications
  ADD CONSTRAINT in_app_notifications_kind_check
  CHECK (kind IN (
    'meeting',
    'event',
    'event_reminder',
    'group_chat',
    'group_message',
    'private_chat',
    'private_message',
    'team_update',
    'system'
  ));

ALTER TABLE public.in_app_notifications
  ADD COLUMN IF NOT EXISTS actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

-- Delete and Insert RLS policies
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polrelid = 'public.in_app_notifications'::regclass AND polname = 'Users can delete own notifications'
  ) THEN
    CREATE POLICY "Users can delete own notifications"
      ON public.in_app_notifications
      FOR DELETE
      USING (auth.uid() = user_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policy WHERE polrelid = 'public.in_app_notifications'::regclass AND polname = 'Authenticated users can insert notifications'
  ) THEN
    CREATE POLICY "Authenticated users can insert notifications"
      ON public.in_app_notifications
      FOR INSERT
      TO authenticated
      WITH CHECK (true);
  END IF;
END $$;
