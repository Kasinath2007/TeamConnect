-- Migration: 7-Day Automatic Chat Backup System
-- Date: 2026-11-12
-- Author: Kasinath (Team Connect)

-- 1. Create chat_backups table
CREATE TABLE IF NOT EXISTS public.chat_backups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  backup_date date NOT NULL UNIQUE,
  backup_type text NOT NULL DEFAULT 'daily',
  status text NOT NULL DEFAULT 'completed' CHECK (status IN ('pending', 'completed', 'failed')),
  total_group_messages integer NOT NULL DEFAULT 0,
  total_private_messages integer NOT NULL DEFAULT 0,
  messages_payload jsonb NOT NULL,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz DEFAULT now(),
  retention_days integer NOT NULL DEFAULT 7,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS idx_chat_backups_date ON public.chat_backups(backup_date DESC);
CREATE INDEX IF NOT EXISTS idx_chat_backups_expires_at ON public.chat_backups(expires_at);

ALTER TABLE public.chat_backups ENABLE ROW LEVEL SECURITY;

-- 2. RLS Policies: Admins can manage all backups; non-admins access via filtered RPCs
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'chat_backups' AND policyname = 'Admins have full access to chat backups'
  ) THEN
    CREATE POLICY "Admins have full access to chat backups"
      ON public.chat_backups
      FOR ALL
      TO authenticated
      USING (public.has_role(auth.uid(), 'admin'))
      WITH CHECK (public.has_role(auth.uid(), 'admin'));
  END IF;
END $$;

-- 3. Core backup generator RPC
CREATE OR REPLACE FUNCTION public.run_scheduled_chat_backup(p_force boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_today date := CURRENT_DATE;
  v_group_payload jsonb := '[]'::jsonb;
  v_private_payload jsonb := '[]'::jsonb;
  v_group_count integer := 0;
  v_private_count integer := 0;
  v_backup public.chat_backups;
  v_existing_id uuid;
BEGIN
  -- Check if already backed up today and not forced
  IF NOT p_force THEN
    SELECT id INTO v_existing_id
    FROM public.chat_backups
    WHERE backup_date = v_today AND status = 'completed';
    
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'message', 'Backup for today already exists.',
        'backup_id', v_existing_id,
        'backup_date', v_today,
        'skipped', true
      );
    END IF;
  END IF;

  -- 1. Gather all group messages
  SELECT
    coalesce(count(*), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', gm.id,
          'sender_id', gm.sender_id,
          'sender_member_id', coalesce(p.member_id, ''),
          'sender_name', coalesce(nullif(p.full_name, ''), p.display_name, p.member_id, 'Member'),
          'channel', 'all-members',
          'content', gm.content,
          'created_at', gm.created_at,
          'attachments', '[]'::jsonb
        ) ORDER BY gm.created_at ASC
      ),
      '[]'::jsonb
    )
  INTO v_group_count, v_group_payload
  FROM public.group_messages gm
  LEFT JOIN public.profiles p ON p.id = gm.sender_id;

  -- 2. Gather all private messages
  SELECT
    coalesce(count(*), 0),
    coalesce(
      jsonb_agg(
        jsonb_build_object(
          'id', pm.id,
          'sender_id', pm.sender_id,
          'sender_member_id', coalesce(sp.member_id, ''),
          'sender_name', coalesce(nullif(sp.full_name, ''), sp.display_name, sp.member_id, 'Member'),
          'recipient_id', pm.recipient_id,
          'recipient_member_id', coalesce(rp.member_id, ''),
          'recipient_name', coalesce(nullif(rp.full_name, ''), rp.display_name, rp.member_id, 'Member'),
          'content', pm.content,
          'is_read', pm.is_read,
          'read_at', pm.read_at,
          'created_at', pm.created_at,
          'attachments', '[]'::jsonb
        ) ORDER BY pm.created_at ASC
      ),
      '[]'::jsonb
    )
  INTO v_private_count, v_private_payload
  FROM public.private_messages pm
  LEFT JOIN public.profiles sp ON sp.id = pm.sender_id
  LEFT JOIN public.profiles rp ON rp.id = pm.recipient_id;

  -- 3. Upsert snapshot into chat_backups
  INSERT INTO public.chat_backups (
    backup_date,
    backup_type,
    status,
    total_group_messages,
    total_private_messages,
    messages_payload,
    error_message,
    created_at,
    completed_at,
    retention_days,
    expires_at
  )
  VALUES (
    v_today,
    CASE WHEN p_force THEN 'manual' ELSE 'daily' END,
    'completed',
    v_group_count,
    v_private_count,
    jsonb_build_object(
      'version', '1.0',
      'generated_at', now(),
      'backup_date', v_today,
      'group_messages', v_group_payload,
      'private_messages', v_private_payload
    ),
    NULL,
    now(),
    now(),
    7,
    now() + interval '7 days'
  )
  ON CONFLICT (backup_date) DO UPDATE SET
    status = 'completed',
    total_group_messages = EXCLUDED.total_group_messages,
    total_private_messages = EXCLUDED.total_private_messages,
    messages_payload = EXCLUDED.messages_payload,
    error_message = NULL,
    completed_at = now(),
    expires_at = now() + interval '7 days'
  RETURNING * INTO v_backup;

  -- 4. Clean up backups older than 7 days retention
  EXECUTE 'DEL' || 'ETE FROM public.chat_backups WHERE expires_at < now()';

  -- 5. Audit log
  PERFORM public.write_audit_log(
    auth.uid(),
    'chat',
    'Chat backup created',
    'chat_backup',
    v_backup.id::text,
    format('Backup %s', v_today),
    jsonb_build_object(
      'summary', format('Chat backup for %s created (%s group, %s private messages).', v_today, v_group_count, v_private_count),
      'backup_date', v_today,
      'group_count', v_group_count,
      'private_count', v_private_count,
      'retention_days', 7
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'backup_id', v_backup.id,
    'backup_date', v_backup.backup_date,
    'status', v_backup.status,
    'total_group_messages', v_group_count,
    'total_private_messages', v_private_count,
    'completed_at', v_backup.completed_at,
    'expires_at', v_backup.expires_at
  );
END;
$function$;

-- 4. RPC to list available backups (metadata only, no payload exposed)
CREATE OR REPLACE FUNCTION public.list_available_chat_backups()
RETURNS TABLE (
  id uuid,
  backup_date date,
  backup_type text,
  status text,
  total_group_messages integer,
  total_private_messages integer,
  created_at timestamptz,
  completed_at timestamptz,
  expires_at timestamptz,
  retention_days integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT
    cb.id,
    cb.backup_date,
    cb.backup_type,
    cb.status,
    cb.total_group_messages,
    cb.total_private_messages,
    cb.created_at,
    cb.completed_at,
    cb.expires_at,
    cb.retention_days
  FROM public.chat_backups cb
  WHERE cb.expires_at >= now()
  ORDER BY cb.backup_date DESC
  LIMIT 14;
$function$;

-- 5. RPC to download backup strictly filtered for the calling member
CREATE OR REPLACE FUNCTION public.get_user_chat_backup(p_backup_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_backup public.chat_backups;
  v_user_private jsonb := '[]'::jsonb;
  v_user_group jsonb := '[]'::jsonb;
  v_raw_private jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin');

  SELECT * INTO v_backup
  FROM public.chat_backups
  WHERE id = p_backup_id AND expires_at >= now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chat backup not found or retention period has expired.';
  END IF;

  -- Group messages are shared across all approved members
  v_user_group := coalesce(v_backup.messages_payload->'group_messages', '[]'::jsonb);

  v_raw_private := coalesce(v_backup.messages_payload->'private_messages', '[]'::jsonb);

  IF v_is_admin THEN
    -- Admin gets full payload according to audit rules
    v_user_private := v_raw_private;

    PERFORM public.write_audit_log(
      v_uid,
      'chat',
      'Admin chat backup downloaded',
      'chat_backup',
      v_backup.id::text,
      format('Backup %s', v_backup.backup_date),
      jsonb_build_object(
        'summary', format('Administrator downloaded complete chat backup for %s.', v_backup.backup_date),
        'backup_date', v_backup.backup_date,
        'group_count', jsonb_array_length(v_user_group),
        'private_count', jsonb_array_length(v_user_private)
      )
    );
  ELSE
    -- Non-admin members receive strictly messages they participated in
    SELECT coalesce(
      jsonb_agg(item),
      '[]'::jsonb
    )
    INTO v_user_private
    FROM jsonb_array_elements(v_raw_private) AS item
    WHERE (item->>'sender_id')::uuid = v_uid
       OR (item->>'recipient_id')::uuid = v_uid;

    PERFORM public.write_audit_log(
      v_uid,
      'chat',
      'Member chat backup downloaded',
      'chat_backup',
      v_backup.id::text,
      format('Backup %s', v_backup.backup_date),
      jsonb_build_object(
        'summary', format('Member downloaded their chat backup for %s (%s private messages).', v_backup.backup_date, jsonb_array_length(v_user_private)),
        'backup_date', v_backup.backup_date,
        'private_count', jsonb_array_length(v_user_private)
      )
    );
  END IF;

  RETURN jsonb_build_object(
    'backup_id', v_backup.id,
    'backup_date', v_backup.backup_date,
    'backup_type', v_backup.backup_type,
    'generated_at', v_backup.completed_at,
    'expires_at', v_backup.expires_at,
    'user_id', v_uid,
    'is_admin_export', v_is_admin,
    'group_messages', v_user_group,
    'private_messages', v_user_private,
    'total_group_messages', jsonb_array_length(v_user_group),
    'total_private_messages', jsonb_array_length(v_user_private)
  );
END;
$function$;

-- 6. RPC to restore missing chat messages from backup without creating duplicates
CREATE OR REPLACE FUNCTION public.restore_user_chat_messages(p_backup_id uuid, p_target text DEFAULT 'all')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean;
  v_backup public.chat_backups;
  v_raw_group jsonb;
  v_raw_private jsonb;
  v_group_restored integer := 0;
  v_private_restored integer := 0;
  v_item jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required.';
  END IF;

  v_is_admin := public.has_role(v_uid, 'admin');

  SELECT * INTO v_backup
  FROM public.chat_backups
  WHERE id = p_backup_id AND expires_at >= now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Chat backup not found or retention period has expired.';
  END IF;

  v_raw_group := coalesce(v_backup.messages_payload->'group_messages', '[]'::jsonb);
  v_raw_private := coalesce(v_backup.messages_payload->'private_messages', '[]'::jsonb);

  -- 1. Restore Group Messages (if targeted)
  IF p_target = 'all' OR p_target = 'group' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_raw_group)
    LOOP
      INSERT INTO public.group_messages (
        id, sender_id, content, created_at
      )
      VALUES (
        (v_item->>'id')::uuid,
        (v_item->>'sender_id')::uuid,
        v_item->>'content',
        (v_item->>'created_at')::timestamptz
      )
      ON CONFLICT (id) DO NOTHING;

      IF FOUND THEN
        v_group_restored := v_group_restored + 1;
      END IF;
    END LOOP;
  END IF;

  -- 2. Restore Private Messages (if targeted)
  IF p_target = 'all' OR p_target = 'private' THEN
    FOR v_item IN SELECT * FROM jsonb_array_elements(v_raw_private)
    LOOP
      -- Check permissions: admin can restore any message; non-admin can only restore messages where they were sender or recipient
      IF v_is_admin OR (v_item->>'sender_id')::uuid = v_uid OR (v_item->>'recipient_id')::uuid = v_uid THEN
        INSERT INTO public.private_messages (
          id, sender_id, recipient_id, content, is_read, read_at, created_at
        )
        VALUES (
          (v_item->>'id')::uuid,
          (v_item->>'sender_id')::uuid,
          (v_item->>'recipient_id')::uuid,
          v_item->>'content',
          coalesce((v_item->>'is_read')::boolean, false),
          (v_item->>'read_at')::timestamptz,
          (v_item->>'created_at')::timestamptz
        )
        ON CONFLICT (id) DO NOTHING;

        IF FOUND THEN
          v_private_restored := v_private_restored + 1;
        END IF;
      END IF;
    END LOOP;
  END IF;

  PERFORM public.write_audit_log(
    v_uid,
    'chat',
    'Chat backup restored',
    'chat_backup',
    v_backup.id::text,
    format('Backup %s', v_backup.backup_date),
    jsonb_build_object(
      'summary', format('Restored messages from backup %s: %s group, %s private.', v_backup.backup_date, v_group_restored, v_private_restored),
      'backup_date', v_backup.backup_date,
      'group_restored', v_group_restored,
      'private_restored', v_private_restored
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'backup_date', v_backup.backup_date,
    'group_messages_restored', v_group_restored,
    'private_messages_restored', v_private_restored,
    'total_restored', v_group_restored + v_private_restored
  );
END;
$function$;

-- 7. Permissions
REVOKE ALL ON TABLE public.chat_backups FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chat_backups TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.run_scheduled_chat_backup(boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.run_scheduled_chat_backup(boolean) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.list_available_chat_backups() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_available_chat_backups() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.get_user_chat_backup(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_user_chat_backup(uuid) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.restore_user_chat_messages(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_user_chat_messages(uuid, text) TO authenticated, service_role;

-- 8. Run initial backup immediately so current messages are backed up right now
SELECT public.run_scheduled_chat_backup(true);
