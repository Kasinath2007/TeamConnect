import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrackPublication,
  type LocalTrackPublication,
  type Participant,
} from 'livekit-client'
import { useAuth } from '../hooks/useAuth'
import {
  endMeetingRoom,
  fetchMeetingByRoomName,
  fetchMeetingMessages,
  getLiveKitToken,
  kickParticipant as apiKickParticipant,
  muteAllMeetingParticipants,
  sendMeetingMessage,
  toggleMeetingLock as apiToggleLock,
  type LiveKitTokenResponse,
} from '../services/meetings'
import type { Meeting } from '../types/database'

export interface TrackInfo {
  participantIdentity: string
  participantName: string
  participantMemberId: string
  avatarUrl: string | null
  track: Track
  publication: RemoteTrackPublication | LocalTrackPublication
  isLocal: boolean
  source: Track.Source
}

export interface ChatMessage {
  id: string
  senderId: string
  senderName: string
  senderMemberId: string
  avatarUrl: string | null
  content: string
  timestamp: string
}

export interface ReactionItem {
  id: string
  participantIdentity: string
  emoji: string
}

export interface ActiveMeetingContextValue {
  activeMeeting: Meeting | null
  connectionInfo: LiveKitTokenResponse | null
  room: Room | null
  activeRoomName: string | null
  isConnecting: boolean
  connectionState: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected'
  connectionError: string | null
  isMicEnabled: boolean
  isCameraEnabled: boolean
  isScreenSharing: boolean
  participants: Participant[]
  tracks: TrackInfo[]
  activeSpeakerIds: string[]
  chatMessages: ChatMessage[]
  unreadChatCount: number
  isHandRaised: boolean
  raisedHands: Record<string, { name: string; timestamp: number }>
  activeReactions: ReactionItem[]
  isHost: boolean
  isLocked: boolean
  isMinimized: boolean
  joinMeeting: (roomName: string, meetingRecord?: Meeting | null) => Promise<void>
  leaveMeeting: () => Promise<void>
  endMeetingForAll: () => Promise<void>
  minimizeMeeting: () => void
  restoreMeeting: () => Promise<void>
  toggleMic: () => Promise<void>
  toggleCamera: () => Promise<void>
  toggleScreenShare: () => Promise<void>
  sendChatMessage: (content: string) => Promise<void>
  clearUnreadChatCount: () => void
  toggleHandRaise: () => Promise<void>
  sendReaction: (emoji: string) => Promise<void>
  toggleLock: () => Promise<void>
  kickParticipant: (identity: string) => Promise<void>
  muteAllParticipants: () => Promise<void>
}

const ActiveMeetingContext = createContext<ActiveMeetingContextValue | undefined>(undefined)

export function ActiveMeetingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()

  const [activeMeeting, setActiveMeeting] = useState<Meeting | null>(null)
  const [connectionInfo, setConnectionInfo] = useState<LiveKitTokenResponse | null>(null)
  const [activeRoomName, setActiveRoomName] = useState<string | null>(null)
  const [room, setRoom] = useState<Room | null>(null)
  const [isConnecting, setIsConnecting] = useState(false)
  const [connectionState, setConnectionState] = useState<'idle' | 'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('idle')
  const [connectionError, setConnectionError] = useState<string | null>(null)

  const [isMicEnabled, setIsMicEnabled] = useState(true)
  const [isCameraEnabled, setIsCameraEnabled] = useState(true)
  const [isScreenSharing, setIsScreenSharing] = useState(false)

  const [participants, setParticipants] = useState<Participant[]>([])
  const [tracks, setTracks] = useState<TrackInfo[]>([])
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<string[]>([])

  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [unreadChatCount, setUnreadChatCount] = useState(0)

  const [isHandRaised, setIsHandRaised] = useState(false)
  const [raisedHands, setRaisedHands] = useState<Record<string, { name: string; timestamp: number }>>({})
  const [activeReactions, setActiveReactions] = useState<ReactionItem[]>([])

  const [isLocked, setIsLocked] = useState(false)
  const [isMinimized, setIsMinimized] = useState(false)

  const roomRef = useRef<Room | null>(null)
  const isLeavingRef = useRef(false)
  const isCameraEnabledRef = useRef(isCameraEnabled)
  useEffect(() => {
    isCameraEnabledRef.current = isCameraEnabled
  }, [isCameraEnabled])

  const isHost = Boolean(connectionInfo?.isHost)

  // Helper to extract metadata from participant
  const getParticipantMeta = useCallback((p: Participant) => {
    try {
      if (p.metadata) {
        return JSON.parse(p.metadata) as { member_id?: string; avatar_url?: string; is_host?: boolean }
      }
    } catch {
      // Ignore
    }
    return {}
  }, [])

  // Helper to synchronize tracks across local and remote participants
  const updateAllTracks = useCallback(() => {
    const activeRoom = roomRef.current
    if (!activeRoom) return
    const trackList: TrackInfo[] = []

    // Local tracks
    activeRoom.localParticipant.trackPublications.forEach((pub) => {
      if (pub.track) {
        const meta = getParticipantMeta(activeRoom.localParticipant)
        trackList.push({
          participantIdentity: activeRoom.localParticipant.identity,
          participantName: activeRoom.localParticipant.name || 'You',
          participantMemberId: meta.member_id || '',
          avatarUrl: meta.avatar_url || null,
          track: pub.track,
          publication: pub,
          isLocal: true,
          source: pub.source,
        })
      }
    })

    // Remote tracks
    activeRoom.remoteParticipants.forEach((p) => {
      const meta = getParticipantMeta(p)
      p.trackPublications.forEach((pub) => {
        if (pub.track && pub.isSubscribed) {
          trackList.push({
            participantIdentity: p.identity,
            participantName: p.name || 'Participant',
            participantMemberId: meta.member_id || '',
            avatarUrl: meta.avatar_url || null,
            track: pub.track,
            publication: pub,
            isLocal: false,
            source: pub.source,
          })
        }
      })
    })

    setTracks(trackList)
    setParticipants([activeRoom.localParticipant, ...Array.from(activeRoom.remoteParticipants.values())])

    // Synchronize local screen sharing flag
    const hasLocalScreenShare = activeRoom.localParticipant.isScreenShareEnabled
    setIsScreenSharing(hasLocalScreenShare)
  }, [getParticipantMeta])

  // Visibility and tab switching resilience
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const videos = document.querySelectorAll<HTMLVideoElement>('video')
        videos.forEach((v) => {
          if (v.paused) {
            v.play().catch(() => {})
          }
        })

        const activeRoom = roomRef.current
        if (activeRoom && isCameraEnabledRef.current) {
          const camPub = activeRoom.localParticipant.getTrackPublication(Track.Source.Camera)
          if (camPub && camPub.isMuted) {
            camPub.unmute?.().catch?.(() => {})
          }
        }
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
    }
  }, [])

  // Leave active meeting cleanly: disconnect LiveKit, stop all local tracks, and clear state
  const leaveMeeting = useCallback(async () => {
    if (isLeavingRef.current) return
    isLeavingRef.current = true

    const currentRoom = roomRef.current
    roomRef.current = null

    if (currentRoom) {
      try {
        // Explicitly release hardware webcam and microphone media streams
        const local = currentRoom.localParticipant
        if (local) {
          local.trackPublications.forEach((pub) => {
            try {
              if (pub.track) {
                pub.track.stop()
                pub.track.mediaStreamTrack?.stop()
              }
            } catch {
              // Ignore hardware stop errors
            }
          })
        }
        await currentRoom.disconnect(true)
      } catch (err) {
        console.error('LiveKit disconnect error during leave:', err)
      }
    }

    setRoom(null)
    setActiveMeeting(null)
    setConnectionInfo(null)
    setActiveRoomName(null)
    setIsConnecting(false)
    setConnectionState('idle')
    setConnectionError(null)
    setIsMicEnabled(true)
    setIsCameraEnabled(true)
    setIsScreenSharing(false)
    setParticipants([])
    setTracks([])
    setActiveSpeakerIds([])
    setChatMessages([])
    setUnreadChatCount(0)
    setIsHandRaised(false)
    setRaisedHands({})
    setActiveReactions([])
    setIsLocked(false)
    setIsMinimized(false)

    setTimeout(() => {
      isLeavingRef.current = false
    }, 400)
  }, [])

  // Join a meeting room
  const joinMeeting = useCallback(
    async (roomName: string, meetingRecord?: Meeting | null) => {
      if (!user?.id) return

      // If already connected to this exact room, keep it without reconnecting!
      if (roomRef.current && activeRoomName === roomName && connectionState === 'connected') {
        return
      }

      // If in another room, leave it first
      if (roomRef.current) {
        leaveMeeting()
      }

      setIsConnecting(true)
      setConnectionState('connecting')
      setConnectionError(null)
      setActiveRoomName(roomName)

      try {
        const tokenRes = await getLiveKitToken({
          roomName,
          meetingId: meetingRecord?.id,
        })

        if (tokenRes.waiting || !tokenRes.token || !tokenRes.url) {
          setConnectionError(tokenRes.message || 'You are in the waiting room or token was not issued.')
          setIsConnecting(false)
          setConnectionState('idle')
          return
        }

        let record = meetingRecord || tokenRes.meeting || null
        if (!record) {
          record = await fetchMeetingByRoomName(roomName)
        }

        setActiveMeeting(record)
        setConnectionInfo(tokenRes)
        setIsLocked(Boolean(record?.is_locked))

        // Create persistent LiveKit Room instance
        const newRoom = new Room({
          adaptiveStream: false,
          dynacast: true,
          audioCaptureDefaults: {
            autoGainControl: true,
            echoCancellation: true,
            noiseSuppression: true,
          },
          videoCaptureDefaults: {
            resolution: { width: 1280, height: 720, frameRate: 30 },
          },
        })

        roomRef.current = newRoom

        newRoom
          .on(RoomEvent.Connected, () => {
            setIsConnecting(false)
            setConnectionState('connected')
            setRoom(newRoom)
            updateAllTracks()

            // Handle default mic state (if room has active mute policy and user is not host, start muted)
            if (tokenRes.mutedOnJoin && !tokenRes.isHost) {
              setIsMicEnabled(false)
              void newRoom.localParticipant.setMicrophoneEnabled(false)
            } else {
              void newRoom.localParticipant.setMicrophoneEnabled(true).catch(() => setIsMicEnabled(false))
            }
            void newRoom.localParticipant.setCameraEnabled(true).catch(() => setIsCameraEnabled(false))
          })
          .on(RoomEvent.Reconnecting, () => {
            setConnectionState('reconnecting')
          })
          .on(RoomEvent.Reconnected, () => {
            setConnectionState('connected')
            updateAllTracks()
          })
          .on(RoomEvent.Disconnected, () => {
            leaveMeeting()
          })
          .on(RoomEvent.TrackSubscribed, (track: Track) => {
            if (track.kind === Track.Kind.Audio) {
              const audioElement = track.attach()
              audioElement.style.display = 'none'
              document.body.appendChild(audioElement)
            }
            updateAllTracks()
          })
          .on(RoomEvent.TrackUnsubscribed, (track: Track) => {
            const elements = track.detach()
            elements.forEach((el) => {
              if (el.parentNode) el.parentNode.removeChild(el)
            })
            updateAllTracks()
          })
          .on(RoomEvent.TrackPublished, updateAllTracks)
          .on(RoomEvent.TrackUnpublished, updateAllTracks)
          .on(RoomEvent.TrackMuted, updateAllTracks)
          .on(RoomEvent.TrackUnmuted, updateAllTracks)
          .on(RoomEvent.LocalTrackPublished, (pub) => {
            if (pub.source === Track.Source.ScreenShare) {
              setIsScreenSharing(true)
            }
            updateAllTracks()
          })
          .on(RoomEvent.LocalTrackUnpublished, (pub) => {
            if (pub.source === Track.Source.ScreenShare) {
              setIsScreenSharing(false)
            }
            updateAllTracks()
          })
          .on(RoomEvent.ParticipantConnected, updateAllTracks)
          .on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
            updateAllTracks()
            setRaisedHands((prev) => {
              if (!prev[p.identity]) return prev
              const copy = { ...prev }
              delete copy[p.identity]
              return copy
            })
          })
          .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
            setActiveSpeakerIds(speakers.map((s) => s.identity))
          })
          .on(RoomEvent.RoomMetadataChanged, (metadata: string) => {
            try {
              const parsed = JSON.parse(metadata)
              if (parsed.muted_all_at && !tokenRes.isHost) {
                void newRoom.localParticipant.setMicrophoneEnabled(false)
                setIsMicEnabled(false)
              }
            } catch {
              // Ignore
            }
          })
          .on(RoomEvent.DataReceived, (payload: Uint8Array, participant?: RemoteParticipant) => {
            try {
              const str = new TextDecoder().decode(payload)
              const data = JSON.parse(str)

              if (data.type === 'chat') {
                const newMsg: ChatMessage = {
                  id: data.id || Math.random().toString(),
                  senderId: participant?.identity || data.senderId,
                  senderName: participant?.name || data.senderName || 'Member',
                  senderMemberId: data.senderMemberId || '',
                  avatarUrl: data.avatarUrl || null,
                  content: data.content,
                  timestamp: data.timestamp || new Date().toISOString(),
                }
                setChatMessages((prev) => [...prev, newMsg])
                setUnreadChatCount((c) => c + 1)
              } else if (data.type === 'reaction') {
                const reactionId = Math.random().toString(36).substring(2, 9)
                const identity = participant?.identity || data.senderId
                setActiveReactions((prev) => [
                  ...prev,
                  { id: reactionId, participantIdentity: identity, emoji: data.emoji },
                ])
                setTimeout(() => {
                  setActiveReactions((prev) => prev.filter((r) => r.id !== reactionId))
                }, 3500)
              } else if (data.type === 'hand_raise') {
                const identity = participant?.identity || data.senderId
                if (data.raised) {
                  setRaisedHands((prev) => ({
                    ...prev,
                    [identity]: { name: participant?.name || data.name || 'Member', timestamp: Date.now() },
                  }))
                } else {
                  setRaisedHands((prev) => {
                    const copy = { ...prev }
                    delete copy[identity]
                    return copy
                  })
                }
              } else if (data.type === 'host_mute_all') {
                if (!tokenRes.isHost) {
                  void newRoom.localParticipant.setMicrophoneEnabled(false)
                  setIsMicEnabled(false)
                  window.dispatchEvent(new CustomEvent('meeting:host_muted_all'))
                }
                updateAllTracks()
              } else if (data.type === 'meeting_ended') {
                leaveMeeting()
              }
            } catch {
              // Ignore
            }
          })

        // Connect
        await newRoom.connect(tokenRes.url, tokenRes.token)

        // Load historical chat messages if meeting record exists
        if (record?.id) {
          void fetchMeetingMessages(record.id).then((msgs) => {
            setChatMessages(
              msgs.map((m) => ({
                id: m.id,
                senderId: m.sender_id,
                senderName: m.sender?.full_name || m.sender?.display_name || 'Member',
                senderMemberId: m.sender?.member_id || '',
                avatarUrl: m.sender?.avatar_url || null,
                content: m.content,
                timestamp: m.created_at,
              })),
            )
          })
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err)
        setConnectionError(`Could not connect to LiveKit meeting: ${msg}`)
        setIsConnecting(false)
        setConnectionState('idle')
      }
    },
    [activeRoomName, connectionState, getParticipantMeta, leaveMeeting, user?.id],
  )

  // Toggle Microphone
  const toggleMic = useCallback(async () => {
    const activeRoom = roomRef.current
    if (!activeRoom) return
    const nextState = !isMicEnabled
    try {
      await activeRoom.localParticipant.setMicrophoneEnabled(nextState)
      setIsMicEnabled(nextState)
    } catch {
      // Non-fatal
    }
  }, [isMicEnabled])

  // Toggle Camera
  const toggleCamera = useCallback(async () => {
    const activeRoom = roomRef.current
    if (!activeRoom) return
    const nextState = !isCameraEnabled
    try {
      await activeRoom.localParticipant.setCameraEnabled(nextState)
      setIsCameraEnabled(nextState)
    } catch {
      // Non-fatal
    }
  }, [isCameraEnabled])

  // Toggle Screen Share
  const toggleScreenShare = useCallback(async () => {
    const activeRoom = roomRef.current
    if (!activeRoom) return
    const nextState = !isScreenSharing
    try {
      if (nextState) {
        await activeRoom.localParticipant.setScreenShareEnabled(true, {
          audio: true,
          selfBrowserSurface: 'include',
          surfaceSwitching: 'include',
          systemAudio: 'include',
          resolution: { width: 1920, height: 1080, frameRate: 15 },
          contentHint: 'detail',
        })
        setIsScreenSharing(true)
      } else {
        await activeRoom.localParticipant.setScreenShareEnabled(false)
        setIsScreenSharing(false)
      }
      updateAllTracks()
    } catch (err) {
      console.warn('Screen share toggle ended or cancelled:', err)
      setIsScreenSharing(false)
      updateAllTracks()
    }
  }, [isScreenSharing, updateAllTracks])

  // Send In-Meeting Chat Message
  const sendChatMessage = useCallback(
    async (content: string) => {
      const activeRoom = roomRef.current
      if (!activeRoom || !user || !content.trim()) return

      const text = content.trim()
      const meta = getParticipantMeta(activeRoom.localParticipant)
      const msgObj: ChatMessage = {
        id: Math.random().toString(36).substring(2, 9),
        senderId: user.id,
        senderName: activeRoom.localParticipant.name || 'You',
        senderMemberId: meta.member_id || '',
        avatarUrl: meta.avatar_url || null,
        content: text,
        timestamp: new Date().toISOString(),
      }

      setChatMessages((prev) => [...prev, msgObj])

      try {
        const payload = new TextEncoder().encode(JSON.stringify({ type: 'chat', ...msgObj }))
        await activeRoom.localParticipant.publishData(payload, { reliable: true })
      } catch {
        // Non-fatal
      }

      if (activeMeeting?.id) {
        void sendMeetingMessage(activeMeeting.id, user.id, text)
      }
    },
    [activeMeeting?.id, getParticipantMeta, user],
  )

  const clearUnreadChatCount = useCallback(() => {
    setUnreadChatCount(0)
  }, [])

  // Toggle Hand Raise (✋)
  const toggleHandRaise = useCallback(async () => {
    const activeRoom = roomRef.current
    if (!activeRoom) return
    const next = !isHandRaised
    setIsHandRaised(next)

    if (next) {
      setRaisedHands((prev) => ({
        ...prev,
        [activeRoom.localParticipant.identity]: { name: 'You', timestamp: Date.now() },
      }))
    } else {
      setRaisedHands((prev) => {
        const copy = { ...prev }
        delete copy[activeRoom.localParticipant.identity]
        return copy
      })
    }

    try {
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: 'hand_raise',
          senderId: activeRoom.localParticipant.identity,
          name: activeRoom.localParticipant.name || 'You',
          raised: next,
        }),
      )
      await activeRoom.localParticipant.publishData(payload, { reliable: true })
    } catch {
      // Non-fatal
    }
  }, [isHandRaised])

  // Send Floating Emoji Reaction
  const sendReaction = useCallback(async (emoji: string) => {
    const activeRoom = roomRef.current
    if (!activeRoom) return

    const reactionId = Math.random().toString(36).substring(2, 9)
    setActiveReactions((prev) => [
      ...prev,
      { id: reactionId, participantIdentity: activeRoom.localParticipant.identity, emoji },
    ])
    setTimeout(() => {
      setActiveReactions((prev) => prev.filter((r) => r.id !== reactionId))
    }, 3500)

    try {
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: 'reaction',
          senderId: activeRoom.localParticipant.identity,
          emoji,
        }),
      )
      await activeRoom.localParticipant.publishData(payload, { reliable: false })
    } catch {
      // Non-fatal
    }
  }, [])

  // Host Control: End Meeting For All
  const endMeetingForAll = useCallback(async () => {
    if (!activeMeeting?.id || !activeRoomName) return
    const activeRoom = roomRef.current
    if (activeRoom) {
      try {
        const payload = new TextEncoder().encode(JSON.stringify({ type: 'meeting_ended' }))
        await activeRoom.localParticipant.publishData(payload, { reliable: true })
      } catch {
        // Non-fatal
      }
    }
    await endMeetingRoom(activeMeeting.id, activeRoomName)
    leaveMeeting()
  }, [activeMeeting?.id, activeRoomName, leaveMeeting])

  // Host Control: Toggle Room Lock
  const toggleLock = useCallback(async () => {
    if (!activeMeeting?.id) return
    const next = !isLocked
    setIsLocked(next)
    await apiToggleLock(activeMeeting.id, next)
  }, [activeMeeting?.id, isLocked])

  // Host Control: Kick Participant
  const kickParticipant = useCallback(
    async (identity: string) => {
      if (!activeRoomName) return
      await apiKickParticipant(activeRoomName, identity)
    },
    [activeRoomName],
  )

  // Host Control: Mute All Participants (LiveKit server-side RoomService + data broadcast)
  const muteAllParticipants = useCallback(async () => {
    const activeRoom = roomRef.current
    if (!activeRoom || !isHost || !activeRoomName) return

    // 1. LiveKit server-side execution via Edge Function
    await muteAllMeetingParticipants(activeRoomName, activeMeeting?.id)

    // 2. Broadcast data packet so attendees update client state instantly
    try {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'host_mute_all', mutedBy: user?.id }))
      await activeRoom.localParticipant.publishData(payload, { reliable: true })
    } catch {
      // Non-fatal
    }

    // 3. Update all tracks state
    updateAllTracks()
  }, [activeMeeting?.id, activeRoomName, isHost, updateAllTracks, user?.id])

  // Minimize meeting interface so user can browse the website freely without disconnecting
  const minimizeMeeting = useCallback(() => {
    try {
      const doc = document as {
        fullscreenElement?: Element
        webkitFullscreenElement?: Element
        mozFullScreenElement?: Element
        msFullscreenElement?: Element
        exitFullscreen?: () => Promise<void>
        webkitExitFullscreen?: () => Promise<void>
        mozCancelFullScreen?: () => Promise<void>
        msExitFullscreen?: () => Promise<void>
      }
      const activeEl =
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      if (activeEl) {
        if (doc.exitFullscreen) void doc.exitFullscreen()
        else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen()
        else if (doc.mozCancelFullScreen) void doc.mozCancelFullScreen()
        else if (doc.msExitFullscreen) void doc.msExitFullscreen()
      }
    } catch {
      // Non-fatal
    }
    setIsMinimized(true)
  }, [])

  // Restore meeting to fullscreen interface
  const restoreMeeting = useCallback(async () => {
    setIsMinimized(false)
    try {
      const docEl = document.documentElement as {
        requestFullscreen?: () => Promise<void>
        webkitRequestFullscreen?: () => Promise<void>
        mozRequestFullScreen?: () => Promise<void>
        msRequestFullscreen?: () => Promise<void>
      }
      if (docEl.requestFullscreen) {
        await docEl.requestFullscreen()
      } else if (docEl.webkitRequestFullscreen) {
        await docEl.webkitRequestFullscreen()
      } else if (docEl.mozRequestFullScreen) {
        await docEl.mozRequestFullScreen()
      } else if (docEl.msRequestFullscreen) {
        await docEl.msRequestFullscreen()
      }
    } catch {
      // Browser gesture restrictions are non-fatal; full-viewport CSS handles presentation
    }
  }, [])

  // Clean up room on provider unmount (application teardown)
  useEffect(() => {
    return () => {
      if (roomRef.current) {
        try {
          roomRef.current.disconnect()
        } catch {
          // Ignore
        }
      }
    }
  }, [])

  return (
    <ActiveMeetingContext.Provider
      value={{
        activeMeeting,
        connectionInfo,
        room,
        activeRoomName,
        isConnecting,
        connectionState,
        connectionError,
        isMicEnabled,
        isCameraEnabled,
        isScreenSharing,
        participants,
        tracks,
        activeSpeakerIds,
        chatMessages,
        unreadChatCount,
        isHandRaised,
        raisedHands,
        activeReactions,
        isHost,
        isLocked,
        isMinimized,
        joinMeeting,
        leaveMeeting,
        endMeetingForAll,
        minimizeMeeting,
        restoreMeeting,
        toggleMic,
        toggleCamera,
        toggleScreenShare,
        sendChatMessage,
        clearUnreadChatCount,
        toggleHandRaise,
        sendReaction,
        toggleLock,
        kickParticipant,
        muteAllParticipants,
      }}
    >
      {children}
    </ActiveMeetingContext.Provider>
  )
}

export function useActiveMeeting() {
  const context = useContext(ActiveMeetingContext)
  if (!context) {
    throw new Error('useActiveMeeting must be used within an ActiveMeetingProvider')
  }
  return context
}
