import { supabase } from '../lib/supabase'
import type {
  Meeting,
  MeetingInvitation,
  MeetingMessage,
  MeetingStatus,
} from '../types/database'

function generateRoomId(): string {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789'
  let part1 = ''
  let part2 = ''
  for (let i = 0; i < 4; i++) part1 += chars.charAt(Math.floor(Math.random() * chars.length))
  for (let i = 0; i < 4; i++) part2 += chars.charAt(Math.floor(Math.random() * chars.length))
  return `tc-${part1}-${part2}`
}

export interface LiveKitTokenResponse {
  success?: boolean
  token?: string
  url?: string
  roomName?: string
  isHost?: boolean
  meeting?: Meeting | null
  identity?: string
  displayName?: string
  waiting?: boolean
  message?: string
  error?: string
  mutedOnJoin?: boolean
  mutedCount?: number
}

export async function getLiveKitToken(params: {
  roomName: string
  meetingId?: string
  action?: 'get-token' | 'end-room' | 'mute-track' | 'remove-participant' | 'mute-all'
  targetIdentity?: string
  trackSid?: string
  muted?: boolean
}): Promise<LiveKitTokenResponse> {
  const { data, error } = await supabase.functions.invoke('livekit-token', {
    body: params,
  })

  if (error) {
    throw new Error(error.message || 'Failed to connect to video meeting service')
  }

  if (data?.error) {
    throw new Error(data.error)
  }

  return data as LiveKitTokenResponse
}

export async function fetchMeetings(): Promise<{
  live: Meeting[]
  upcoming: Meeting[]
  hosted: Meeting[]
  history: Meeting[]
}> {
  const { data, error } = await supabase
    .from('meetings')
    .select(`
      *,
      host:profiles!host_id(id, member_id, full_name, display_name, avatar_url),
      team:teams!team_id(id, name),
      invitations:meeting_invitations(
        id, meeting_id, user_id, status,
        profile:profiles!user_id(id, member_id, full_name, display_name, avatar_url)
      ),
      participants:meeting_participants(
        id, meeting_id, user_id, role, joined_at, left_at,
        profile:profiles!user_id(id, member_id, full_name, display_name, avatar_url)
      )
    `)
    .order('scheduled_start', { ascending: false })

  if (error) throw new Error(error.message)
  const all = (data || []) as Meeting[]

  const now = new Date()
  const live = all.filter((m) => m.status === 'live')
  const upcoming = all.filter(
    (m) => m.status === 'scheduled' && new Date(m.scheduled_start) >= new Date(now.getTime() - 30 * 60000),
  )
  const history = all.filter(
    (m) => m.status === 'ended' || m.status === 'cancelled' || (m.status === 'scheduled' && new Date(m.scheduled_start) < new Date(now.getTime() - 30 * 60000)),
  )

  return {
    live,
    upcoming,
    hosted: all,
    history,
  }
}

export async function fetchMeetingByRoomName(roomName: string): Promise<Meeting | null> {
  const { data, error } = await supabase
    .from('meetings')
    .select(`
      *,
      host:profiles!host_id(id, member_id, full_name, display_name, avatar_url),
      team:teams!team_id(id, name),
      invitations:meeting_invitations(
        id, meeting_id, user_id, status,
        profile:profiles!user_id(id, member_id, full_name, display_name, avatar_url)
      ),
      participants:meeting_participants(
        id, meeting_id, user_id, role, joined_at, left_at,
        profile:profiles!user_id(id, member_id, full_name, display_name, avatar_url)
      )
    `)
    .eq('room_name', roomName)
    .maybeSingle()

  if (error) throw new Error(error.message)
  return (data as Meeting) || null
}

export async function createMeeting(params: {
  title: string
  description?: string
  hostId: string
  scheduledStart?: string
  durationMinutes?: number
  isInstant?: boolean
  waitingRoomEnabled?: boolean
  scope?: 'workspace' | 'team' | 'invited_only'
  teamId?: string | null
  inviteeIds?: string[]
}): Promise<Meeting> {
  const roomName = generateRoomId()
  const isInstant = Boolean(params.isInstant)
  const scheduledStart = params.scheduledStart || new Date().toISOString()
  const status: MeetingStatus = isInstant ? 'live' : 'scheduled'

  const { data: meeting, error } = await supabase
    .from('meetings')
    .insert({
      room_name: roomName,
      title: params.title.trim(),
      description: params.description?.trim() || null,
      host_id: params.hostId,
      status,
      scheduled_start: scheduledStart,
      duration_minutes: params.durationMinutes || 45,
      is_instant: isInstant,
      waiting_room_enabled: Boolean(params.waitingRoomEnabled),
      scope: params.scope || 'workspace',
      team_id: params.teamId || null,
      started_at: isInstant ? new Date().toISOString() : null,
    })
    .select(`
      *,
      host:profiles!host_id(id, member_id, full_name, display_name, avatar_url)
    `)
    .single()

  if (error) throw new Error(error.message)

  // Insert invitations if provided
  if (params.inviteeIds && params.inviteeIds.length > 0) {
    const rows = params.inviteeIds
      .filter((uid) => uid !== params.hostId)
      .map((uid) => ({
        meeting_id: meeting.id,
        user_id: uid,
        invited_by: params.hostId,
        status: 'invited' as const,
      }))

    if (rows.length > 0) {
      await supabase.from('meeting_invitations').insert(rows)
    }
  }

  return meeting as Meeting
}

export async function startInstantMeeting(
  hostId: string,
  title = 'Instant Team Meeting',
): Promise<Meeting> {
  return createMeeting({
    title,
    hostId,
    isInstant: true,
    scope: 'workspace',
  })
}

export async function updateMeetingStatus(
  meetingId: string,
  status: MeetingStatus,
): Promise<void> {
  const updates: Record<string, unknown> = {
    status,
    updated_at: new Date().toISOString(),
  }
  if (status === 'live') {
    updates.started_at = new Date().toISOString()
  } else if (status === 'ended') {
    updates.ended_at = new Date().toISOString()
  }

  const { error } = await supabase
    .from('meetings')
    .update(updates)
    .eq('id', meetingId)

  if (error) throw new Error(error.message)
}

export async function toggleMeetingLock(
  meetingId: string,
  isLocked: boolean,
): Promise<void> {
  const { error } = await supabase
    .from('meetings')
    .update({ is_locked: isLocked, updated_at: new Date().toISOString() })
    .eq('id', meetingId)

  if (error) throw new Error(error.message)
}

export async function deleteMeeting(meetingId: string): Promise<void> {
  const { data, error } = await supabase
    .from('meetings')
    .delete()
    .eq('id', meetingId)
    .select('id')

  if (error) throw new Error(error.message)
  if (!data || data.length === 0) {
    throw new Error('Meeting deletion was not permitted or record was not found.')
  }
}

export async function endMeetingRoom(
  meetingId: string,
  roomName: string,
): Promise<void> {
  await getLiveKitToken({
    roomName,
    meetingId,
    action: 'end-room',
  })
}

export async function kickParticipant(
  roomName: string,
  identity: string,
): Promise<void> {
  await getLiveKitToken({
    roomName,
    action: 'remove-participant',
    targetIdentity: identity,
  })
}

export async function muteParticipantTrack(
  roomName: string,
  identity: string,
  trackSid: string,
  muted: boolean,
): Promise<void> {
  await getLiveKitToken({
    roomName,
    action: 'mute-track',
    targetIdentity: identity,
    trackSid,
    muted,
  })
}

export async function muteAllMeetingParticipants(
  roomName: string,
  meetingId?: string,
): Promise<{ success: boolean; message: string; mutedCount?: number }> {
  const result = await getLiveKitToken({
    roomName,
    meetingId,
    action: 'mute-all',
  })
  return {
    success: result.success ?? true,
    message: result.message || 'All participants have been muted',
    mutedCount: result.mutedCount,
  }
}

export async function inviteMembersToMeeting(
  meetingId: string,
  hostId: string,
  userIds: string[],
): Promise<void> {
  const rows = userIds.map((uid) => ({
    meeting_id: meetingId,
    user_id: uid,
    invited_by: hostId,
    status: 'invited' as const,
  }))

  const { error } = await supabase
    .from('meeting_invitations')
    .upsert(rows, { onConflict: 'meeting_id,user_id' })

  if (error) throw new Error(error.message)
}

export async function respondToMeetingInvitation(
  invitationId: string,
  status: 'accepted' | 'declined',
): Promise<void> {
  const { error } = await supabase
    .from('meeting_invitations')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', invitationId)

  if (error) throw new Error(error.message)
}

export async function setWaitingRoomStatus(
  meetingId: string,
  userId: string,
  status: 'admitted' | 'rejected',
): Promise<void> {
  const { error } = await supabase
    .from('meeting_invitations')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('meeting_id', meetingId)
    .eq('user_id', userId)

  if (error) throw new Error(error.message)
}

export async function fetchUserMeetingInvitations(userId: string): Promise<MeetingInvitation[]> {
  const { data, error } = await supabase
    .from('meeting_invitations')
    .select(`
      *,
      meeting:meetings(
        id, room_name, title, description, scheduled_start, duration_minutes, status, is_instant,
        host:profiles!host_id(id, member_id, full_name, display_name, avatar_url)
      )
    `)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) throw new Error(error.message)
  return (data || []) as MeetingInvitation[]
}

export async function fetchMeetingMessages(meetingId: string): Promise<MeetingMessage[]> {
  const { data, error } = await supabase
    .from('meeting_messages')
    .select(`
      *,
      sender:profiles!sender_id(id, member_id, full_name, display_name, avatar_url)
    `)
    .eq('meeting_id', meetingId)
    .order('created_at', { ascending: true })

  if (error) throw new Error(error.message)
  return (data || []) as MeetingMessage[]
}

export async function sendMeetingMessage(
  meetingId: string,
  senderId: string,
  content: string,
): Promise<MeetingMessage> {
  const { data, error } = await supabase
    .from('meeting_messages')
    .insert({
      meeting_id: meetingId,
      sender_id: senderId,
      content: content.trim(),
    })
    .select(`
      *,
      sender:profiles!sender_id(id, member_id, full_name, display_name, avatar_url)
    `)
    .single()

  if (error) throw new Error(error.message)
  return data as MeetingMessage
}
