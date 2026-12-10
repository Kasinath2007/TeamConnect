import type { UserRole } from './auth'

export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type ProjectStatus = 'planned' | 'ongoing' | 'completed' | 'on_hold'

export type ThemePreference = 'light' | 'dark'

export interface NotificationPreferences {
  group_messages: boolean
  private_messages: boolean
  event_reminders: boolean
  sound?: boolean
}

export interface Profile {
  id: string
  member_id: string
  full_name: string
  display_name: string | null
  department: string | null
  job_title: string | null
  skills: string[]
  bio: string | null
  avatar_url: string | null
  responsibilities: string | null
  approval_status: ApprovalStatus
  must_change_password?: boolean
  password_reset_required_at?: string | null
  theme_preference?: ThemePreference
  github_url?: string | null
  linkedin_url?: string | null
  last_seen_at?: string | null
  last_active_at?: string | null
  is_online?: boolean
  notification_preferences?: NotificationPreferences
  whatsapp_opt_in?: boolean
  whatsapp_opt_in_at?: string | null
  whatsapp_opt_out_at?: string | null
  created_at: string
  updated_at: string
}

export interface PrivateDetails {
  user_id: string
  phone: string | null
  date_of_birth: string | null
  address: string | null
  updated_at: string
}

export interface OrganizationalRole {
  id: string
  name: string
  description: string
  responsibilities: string
  created_at: string
  updated_at: string
}

export interface Team {
  id: string
  name: string
  description: string
  leader_id: string | null
  leader_responsibilities: string
  photo_url: string | null
  photo_path: string | null
  max_members: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface PublicTeamOption {
  id: string
  name: string
  description: string
  photo_url: string | null
  max_members: number
  member_count: number
  available_spaces: number
  is_full: boolean
}

export interface WorkspaceCapacityInfo {
  approved_members: number
  pending_members: number
  max_workspace_capacity: number
  available_workspace_spaces: number
  is_workspace_full: boolean
  total_teams: number
  teams_under_target: number
  target_min_team_capacity: number
  max_team_capacity: number
}

export interface WebsiteBrandingSetting {
  logo_url: string | null
  logo_path: string | null
  logo_size: number
  updated_at?: string | null
}

export interface Project {
  id: string
  name: string
  description: string
  team_id: string | null
  leader_id: string | null
  status: ProjectStatus
  progress: number
  start_date: string | null
  completion_date: string | null
  expected_completion_date: string | null
  actual_completion_date: string | null
  outcome: string
  created_at: string
  updated_at: string
}

export type AuditCategory =
  | 'member'
  | 'profile'
  | 'team'
  | 'project'
  | 'role'
  | 'branding'
  | 'security'
  | 'chat'
  | 'system'

export interface ActivityLog {
  id: number
  user_id: string | null
  category?: AuditCategory | string
  actor_member_id?: string
  actor_name?: string
  actor_role?: UserRole | 'system' | string
  action: string
  target_type?: string | null
  target_id?: string | null
  target_label?: string | null
  status?: 'success' | 'failure' | string
  details: Record<string, unknown>
  created_at: string
}

export interface ActivityLogEntry extends ActivityLog {
  resolved_avatar_url: string | null
}

export type LoginMethod = 'member_id' | 'admin_email'

export interface LoginHistoryRecord {
  id: string
  user_id: string
  member_id: string
  full_name: string
  account_role: UserRole
  login_method: LoginMethod
  login_result: 'success'
  logged_in_at: string
}

export interface LoginHistoryEntry extends LoginHistoryRecord {
  resolved_avatar_url: string | null
}

export type AuditCleanupJobName = 'login_history_cleanup' | 'activity_history_cleanup'

export interface AuditCleanupJob {
  job_name: AuditCleanupJobName
  title: string
  policy_message: string
  retention_days: number
  interval_days: number
  cron_expression: string
  cron_job_id: number | null
  status: 'scheduled' | 'running' | 'succeeded' | 'failed'
  last_run_at: string | null
  next_run_at: string
  last_deleted_count: number
  last_error: string | null
  updated_at: string
}

export type HistoryCategory = 'login_history' | 'activity_logs'
export type HistoryDeletionScope = 'selected' | 'date_range' | 'clear_all'

export interface HistoryDeletionAudit {
  id: string
  deleted_by: string | null
  actor_member_id: string
  actor_name: string
  history_category: HistoryCategory
  deletion_scope: HistoryDeletionScope
  deleted_count: number
  reason: string | null
  date_from: string | null
  date_to: string | null
  created_at: string
}

export interface LoginAppearanceSetting {
  display_image_url: string | null
  display_image_path: string | null
  updated_at?: string | null
}

export interface WhatsAppCancellationSetting {
  enabled: boolean
  updated_at?: string | null
}

export interface GroupMessage {
  id: string
  sender_id: string
  content: string
  created_at: string
}

export interface GroupMessageWithSender extends GroupMessage {
  sender_name: string
  sender_member_id: string
  sender_avatar_url: string | null
}

export interface MemberDirectoryItem extends Profile {
  resolved_avatar_url?: string | null
  teams: Array<{ id: string; name: string }>
  roles: Array<{ id: string; name: string }>
  projects?: Array<{ id: string; name: string }>
  email?: string
  auth_role?: UserRole
}

export interface TeamSummary extends Team {
  leader: (Profile & { resolved_avatar_url?: string | null }) | null
  membersPreview: Array<{ id: string; name: string; resolved_avatar_url?: string | null }>
  memberCount: number
  availableSpaces: number
  isFull: boolean
  completedProjectCount: number
  ongoingProjectCount: number
}

export interface ProjectSummary extends Project {
  team: { id: string; name: string } | null
  leader: (Profile & { resolved_avatar_url?: string | null }) | null
  memberCount: number
}

export interface RoleSummary extends OrganizationalRole {
  memberCount: number
}

export type EventStatus = 'upcoming' | 'ongoing' | 'completed' | 'archived'
export type EventReminderType = '7_days_before' | '2_days_before' | 'night_before' | 'manual_whatsapp'
export type EventReminderStatus = 'scheduled' | 'sent' | 'failed' | 'cancelled'

export interface EventRecord {
  id: string
  title: string
  description: string
  event_date: string
  start_time: string
  end_time: string
  starts_at: string
  ends_at: string
  location: string
  instructions: string
  status: EventStatus
  is_published: boolean
  completed_at: string | null
  retention_days: number
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface EventReminder {
  id: string
  event_id: string
  reminder_type: EventReminderType
  scheduled_for: string
  status: EventReminderStatus
  delivery_channel: 'in_app' | 'whatsapp_prepared' | 'whatsapp_api'
  prepared_message: string
  sent_at: string | null
  error_message: string | null
  created_at: string
  updated_at: string
}

export interface EventWithReminders extends EventRecord {
  reminders: EventReminder[]
}

export type InAppNotificationKind =
  | 'meeting'
  | 'event'
  | 'event_reminder'
  | 'group_chat'
  | 'group_message'
  | 'private_chat'
  | 'private_message'
  | 'team_update'
  | 'system'

export interface InAppNotification {
  id: string
  user_id: string
  kind: InAppNotificationKind
  title: string
  body: string
  link_path: string | null
  reference_id: string | null
  actor_id?: string | null
  metadata?: Record<string, unknown> | null
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface PrivateMessage {
  id: string
  sender_id: string
  recipient_id: string
  content: string
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface PrivateMessageAuditItem {
  id: string
  sender_id: string
  sender_member_id: string
  sender_name: string
  recipient_id: string
  recipient_member_id: string
  recipient_name: string
  content: string
  is_read: boolean
  read_at: string | null
  created_at: string
}

export interface PrivateConversationSummary {
  participant_a_id: string
  participant_a_member_id: string
  participant_a_name: string
  participant_b_id: string
  participant_b_member_id: string
  participant_b_name: string
  total_messages: number
  unread_messages: number
  last_message_content: string
  last_message_at: string
}

export interface ChatBackupSummary {
  id: string
  backup_date: string
  backup_type: 'daily' | 'manual'
  status: 'pending' | 'completed' | 'failed'
  total_group_messages: number
  total_private_messages: number
  created_at: string
  completed_at: string | null
  expires_at: string
  retention_days: number
}

export interface UserChatBackupExport {
  backup_id: string
  backup_date: string
  backup_type: string
  generated_at: string
  expires_at: string
  user_id: string
  is_admin_export: boolean
  group_messages: Array<{
    id: string
    sender_id: string
    sender_member_id: string
    sender_name: string
    channel: string
    content: string
    created_at: string
    attachments: unknown[]
  }>
  private_messages: Array<{
    id: string
    sender_id: string
    sender_member_id: string
    sender_name: string
    recipient_id: string
    recipient_member_id: string
    recipient_name: string
    content: string
    is_read: boolean
    read_at: string | null
    created_at: string
    attachments: unknown[]
  }>
  total_group_messages: number
  total_private_messages: number
}

// ============================================================================
// Video Meetings & LiveKit System
// ============================================================================
export type MeetingStatus = 'scheduled' | 'live' | 'ended' | 'cancelled'
export type MeetingScope = 'workspace' | 'team' | 'invited_only'
export type MeetingInvitationStatus =
  | 'invited'
  | 'accepted'
  | 'declined'
  | 'waiting'
  | 'admitted'
  | 'rejected'
export type MeetingParticipantRole = 'host' | 'co-host' | 'participant'

export interface Meeting {
  id: string
  room_name: string
  title: string
  description: string | null
  host_id: string
  status: MeetingStatus
  scheduled_start: string
  duration_minutes: number
  is_instant: boolean
  is_locked: boolean
  waiting_room_enabled: boolean
  scope: MeetingScope
  team_id: string | null
  started_at: string | null
  ended_at: string | null
  created_at: string
  updated_at: string
  host?: Profile
  team?: Team
  invitations?: MeetingInvitation[]
  participants?: MeetingParticipant[]
}

export interface MeetingInvitation {
  id: string
  meeting_id: string
  user_id: string
  invited_by: string | null
  status: MeetingInvitationStatus
  created_at: string
  updated_at: string
  profile?: Profile
  meeting?: Meeting
}

export interface MeetingParticipant {
  id: string
  meeting_id: string
  user_id: string
  role: MeetingParticipantRole
  joined_at: string
  left_at: string | null
  duration_seconds: number
  profile?: Profile
}

export interface MeetingMessage {
  id: string
  meeting_id: string
  sender_id: string
  content: string
  created_at: string
  sender?: Profile
}

