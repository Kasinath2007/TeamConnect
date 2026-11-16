import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { AccessToken, RoomServiceClient } from 'npm:livekit-server-sdk'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function getEnvKey(primary: string, jsonMapKey: string): string {
  const direct = Deno.env.get(primary)
  if (direct) return direct
  const rawMap = Deno.env.get(jsonMapKey)
  if (rawMap) {
    try {
      const parsed = JSON.parse(rawMap) as Record<string, string>
      if (parsed.default) return parsed.default
    } catch {
      // Ignore
    }
  }
  return ''
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405)
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const serviceRoleKey = getEnvKey('SUPABASE_SERVICE_ROLE_KEY', 'SERVICE_ROLE_KEY')

    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse({ error: 'Missing backend service role configuration' }, 500)
    }

    // 1. Authenticate caller
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })

    const token = authHeader.replace(/^Bearer\s+/i, '').trim()
    const { data: { user }, error: authError } = await adminClient.auth.getUser(token)

    if (authError || !user) {
      return jsonResponse({ error: 'Unauthorized: Invalid or expired session' }, 401)
    }

    // 2. Fetch user profile & roles
    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, member_id, full_name, display_name, avatar_url, approval_status')
      .eq('id', user.id)
      .maybeSingle()

    if (!profile || profile.approval_status !== 'approved') {
      return jsonResponse({ error: 'Your account is not approved to join video meetings' }, 403)
    }

    const { data: userRoleRow } = await adminClient
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .maybeSingle()

    const isAdmin = userRoleRow?.role === 'admin'

    // 3. LiveKit credentials from Supabase secrets
    const livekitUrl = Deno.env.get('LIVEKIT_URL') || ''
    const livekitApiKey = Deno.env.get('LIVEKIT_API_KEY') || ''
    const livekitApiSecret = Deno.env.get('LIVEKIT_API_SECRET') || ''

    if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
      return jsonResponse({
        error: 'LiveKit credentials are not fully configured in Supabase environment secrets',
      }, 500)
    }

    const body = await req.json().catch(() => ({}))
    const { roomName, meetingId, action, targetIdentity, trackSid, muted } = body

    if (!roomName && !meetingId) {
      return jsonResponse({ error: 'roomName or meetingId is required' }, 400)
    }

    // 4. Find meeting record in DB
    let meetingQuery = adminClient.from('meetings').select('*')
    if (meetingId) {
      meetingQuery = meetingQuery.eq('id', meetingId)
    } else {
      meetingQuery = meetingQuery.eq('room_name', roomName)
    }
    const { data: meeting } = await meetingQuery.maybeSingle()

    const effectiveRoomName = meeting?.room_name || roomName
    const isHost = Boolean(meeting && meeting.host_id === user.id) || isAdmin

    // 5. Host control actions (kick, mute, end room)
    if (action && action !== 'get-token') {
      if (!isHost) {
        return jsonResponse({ error: 'Only the meeting host or administrator can perform host controls' }, 403)
      }

      const roomService = new RoomServiceClient(livekitUrl, livekitApiKey, livekitApiSecret)

      if (action === 'end-room') {
        try {
          await roomService.deleteRoom(effectiveRoomName)
        } catch {
          // Non-fatal if room already ended
        }
        if (meeting?.id) {
          await adminClient
            .from('meetings')
            .update({ status: 'ended', ended_at: new Date().toISOString() })
            .eq('id', meeting.id)
        }
        return jsonResponse({ success: true, message: 'Meeting ended' })
      }

      if (action === 'remove-participant' && targetIdentity) {
        await roomService.removeParticipant(effectiveRoomName, targetIdentity)
        return jsonResponse({ success: true, message: `Removed participant ${targetIdentity}` })
      }

      if (action === 'mute-track' && targetIdentity && trackSid) {
        await roomService.mutePublishedTrack(effectiveRoomName, targetIdentity, trackSid, Boolean(muted))
        return jsonResponse({ success: true, message: 'Track mute status updated' })
      }

      if (action === 'mute-all') {
        const participants = await roomService.listParticipants(effectiveRoomName)
        let mutedCount = 0
        for (const p of participants) {
          // Never mute the meeting host / caller
          if (p.identity === user.id) continue
          for (const trk of p.tracks || []) {
            const isAudio =
              trk.type === 0 ||
              String(trk.type).toUpperCase() === 'AUDIO' ||
              trk.source === 1 ||
              String(trk.source).toUpperCase() === 'MICROPHONE'
            if (isAudio && !trk.muted) {
              try {
                await roomService.mutePublishedTrack(effectiveRoomName, p.identity, trk.sid, true)
                mutedCount++
              } catch (muteErr) {
                console.warn(`Could not mute track ${trk.sid} for ${p.identity}:`, muteErr)
              }
            }
          }
        }

        // Save mute policy in LiveKit room metadata for late joiners
        try {
          await roomService.updateRoomMetadata(
            effectiveRoomName,
            JSON.stringify({ muted_all_at: Date.now(), muted_by: user.id }),
          )
        } catch {
          // Non-fatal if room metadata update fails
        }

        // Broadcast reliable data packet to room so client UIs immediately update local mic state
        try {
          const encoder = new TextEncoder()
          const payload = encoder.encode(JSON.stringify({ type: 'host_mute_all', mutedBy: user.id }))
          await roomService.sendData(effectiveRoomName, payload, 0 /* DataPacket_Kind.RELIABLE */)
        } catch (dataErr) {
          console.warn('Could not broadcast mute data packet:', dataErr)
        }

        return jsonResponse({
          success: true,
          message: `Muted ${mutedCount} participant audio track(s)`,
          mutedCount,
        })
      }
    }

    // 6. Access control for joining
    if (meeting) {
      if (meeting.status === 'ended' || meeting.status === 'cancelled') {
        return jsonResponse({ error: 'This meeting has ended' }, 400)
      }

      if (meeting.is_locked && !isHost) {
        return jsonResponse({ error: 'This meeting is locked by the host' }, 403)
      }

      if (meeting.scope === 'invited_only' && !isHost) {
        const { data: invitation } = await adminClient
          .from('meeting_invitations')
          .select('status')
          .eq('meeting_id', meeting.id)
          .eq('user_id', user.id)
          .maybeSingle()

        if (!invitation) {
          return jsonResponse({ error: 'You have not been invited to this private meeting' }, 403)
        }

        if (meeting.waiting_room_enabled && invitation.status !== 'admitted') {
          // Place in waiting room
          if (invitation.status !== 'waiting') {
            await adminClient
              .from('meeting_invitations')
              .update({ status: 'waiting', updated_at: new Date().toISOString() })
              .eq('meeting_id', meeting.id)
              .eq('user_id', user.id)
          }
          return jsonResponse({
            waiting: true,
            message: 'You are in the waiting room. The host will admit you shortly.',
          })
        }
      }

      if (meeting.scope === 'team' && meeting.team_id && !isHost) {
        const { data: teamMember } = await adminClient
          .from('team_members')
          .select('id')
          .eq('team_id', meeting.team_id)
          .eq('user_id', user.id)
          .maybeSingle()

        if (!teamMember) {
          return jsonResponse({ error: 'This meeting is restricted to members of this team' }, 403)
        }
      }

      // If meeting was scheduled and host joins, mark as live
      if (meeting.status === 'scheduled' && isHost) {
        await adminClient
          .from('meetings')
          .update({ status: 'live', started_at: new Date().toISOString() })
          .eq('id', meeting.id)
      }

      // Record participant
      await adminClient
        .from('meeting_participants')
        .upsert(
          {
            meeting_id: meeting.id,
            user_id: user.id,
            role: isHost ? 'host' : 'participant',
            joined_at: new Date().toISOString(),
          },
          { onConflict: 'meeting_id,user_id' },
        )
    }

    // 7. Mint LiveKit AccessToken
    const displayName = profile.full_name || profile.display_name || user.email || 'Team Member'
    const at = new AccessToken(livekitApiKey, livekitApiSecret, {
      identity: user.id,
      name: displayName,
      metadata: JSON.stringify({
        member_id: profile.member_id || '',
        avatar_url: profile.avatar_url || '',
        is_host: isHost,
      }),
      ttl: '4h',
    })

    at.addGrant({
      room: effectiveRoomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
      canPublishData: true,
      roomAdmin: isHost,
      roomRecord: isHost,
    })

    const jwtToken = await at.toJwt()

    // Check if room has an active mute policy for non-hosts
    let mutedOnJoin = false
    if (!isHost) {
      try {
        const roomService = new RoomServiceClient(livekitUrl, livekitApiKey, livekitApiSecret)
        const rooms = await roomService.listRooms([effectiveRoomName])
        if (rooms && rooms.length > 0 && rooms[0].metadata) {
          const roomMeta = JSON.parse(rooms[0].metadata)
          if (roomMeta.muted_all_at) {
            mutedOnJoin = true
          }
        }
      } catch {
        // Non-fatal
      }
    }

    return jsonResponse({
      success: true,
      token: jwtToken,
      url: livekitUrl,
      roomName: effectiveRoomName,
      isHost,
      meeting: meeting || null,
      identity: user.id,
      displayName,
      mutedOnJoin,
    })
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : String(err)
    return jsonResponse({ error: errorMsg }, 500)
  }
})
