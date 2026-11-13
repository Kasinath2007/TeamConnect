import { useEffect, useRef, useState, useCallback, useMemo } from 'react'
import {
  Camera,
  CameraOff,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  MessageSquare,
  Users,
  Shield,
  Lock,
  UserX,
  Send,
  X,
  Video,
  Maximize,
  Minimize,
  Hand,
  Smile,
  Grid,
  Layout,
  VolumeX,
  Pin,
  PinOff,
} from 'lucide-react'
import {
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrackPublication,
  type LocalTrackPublication,
  type Participant,
} from 'livekit-client'
import { useAuth } from '../../hooks/useAuth'
import { Avatar } from '../ui'
import {
  endMeetingRoom,
  kickParticipant,
  sendMeetingMessage,
  fetchMeetingMessages,
  toggleMeetingLock,
  type LiveKitTokenResponse,
} from '../../services/meetings'
import type { Meeting } from '../../types/database'

interface LiveKitMeetingRoomProps {
  connectionInfo: LiveKitTokenResponse
  meeting: Meeting | null
  onLeave: () => void
}

interface TrackInfo {
  participantIdentity: string
  participantName: string
  participantMemberId: string
  avatarUrl: string | null
  track: Track
  publication: RemoteTrackPublication | LocalTrackPublication
  isLocal: boolean
  source: Track.Source
}

interface ChatMessage {
  id: string
  senderId: string
  senderName: string
  senderMemberId: string
  avatarUrl: string | null
  content: string
  timestamp: string
}

interface ReactionItem {
  id: string
  participantIdentity: string
  emoji: string
}

const REACTION_OPTIONS = ['👍', '❤️', '👏', '🎉', '😂', '💡', '🔥', '🚀']

export default function LiveKitMeetingRoom({
  connectionInfo,
  meeting,
  onLeave,
}: LiveKitMeetingRoomProps) {
  const { user } = useAuth()
  const containerRef = useRef<HTMLDivElement | null>(null)

  // Room & Connection lifecycle refs
  const roomRef = useRef<Room | null>(null)
  const onLeaveRef = useRef(onLeave)
  useEffect(() => {
    onLeaveRef.current = onLeave
  }, [onLeave])

  const [room, setRoom] = useState<Room | null>(null)
  const [connecting, setConnecting] = useState(true)
  const [connectionState, setConnectionState] = useState<'connecting' | 'connected' | 'reconnecting' | 'disconnected'>('connecting')
  const [connectionError, setConnectionError] = useState<string | null>(null)

  // Media state
  const [isMicEnabled, setIsMicEnabled] = useState(true)
  const [isCameraEnabled, setIsCameraEnabled] = useState(true)
  const [isScreenSharing, setIsScreenSharing] = useState(false)
  const isCameraEnabledRef = useRef(isCameraEnabled)
  useEffect(() => {
    isCameraEnabledRef.current = isCameraEnabled
  }, [isCameraEnabled])

  // View & UI controls
  const [layoutMode, setLayoutMode] = useState<'grid' | 'speaker'>('grid')
  const [pinnedParticipantId, setPinnedParticipantId] = useState<string | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showReactionsMenu, setShowReactionsMenu] = useState(false)
  const [activeReactions, setActiveReactions] = useState<ReactionItem[]>([])
  const [isHandRaised, setIsHandRaised] = useState(false)
  const [raisedHands, setRaisedHands] = useState<Record<string, { name: string; timestamp: number }>>({})

  // Track map & participants
  const [tracks, setTracks] = useState<TrackInfo[]>([])
  const [participants, setParticipants] = useState<Participant[]>([])
  const [activeSpeakerIds, setActiveSpeakerIds] = useState<string[]>([])

  // Drawer states
  const [showChat, setShowChat] = useState(false)
  const [showParticipants, setShowParticipants] = useState(false)
  const [showHostControls, setShowHostControls] = useState(false)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [messageInput, setMessageInput] = useState('')
  const [unreadChatCount, setUnreadChatCount] = useState(0)

  // Meeting lock
  const [isLocked, setIsLocked] = useState(Boolean(meeting?.is_locked))

  const chatBottomRef = useRef<HTMLDivElement | null>(null)

  const isHost = Boolean(connectionInfo.isHost)
  const roomName = connectionInfo.roomName || meeting?.room_name || 'Meeting'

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

  // Fullscreen state listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', handleFullscreenChange)
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
    }
  }, [])

  const toggleFullscreen = useCallback(async () => {
    if (!containerRef.current) return
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await containerRef.current.requestFullscreen()
      }
    } catch {
      // Non-fatal if browser blocks fullscreen
    }
  }, [])

  // Handle visibility & tab switching: do NOT disconnect, resume video tags, ensure local tracks active
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        // Resume any paused video elements
        const videos = document.querySelectorAll<HTMLVideoElement>('video')
        videos.forEach((v) => {
          if (v.paused) {
            v.play().catch(() => {})
          }
        })

        // Re-verify local camera publication if it was supposed to be enabled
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

  // 1. Initialize and connect LiveKit Room (STABLE LIFECYCLE: depend ONLY on token & URL)
  useEffect(() => {
    if (!connectionInfo.token || !connectionInfo.url) {
      setConnectionError('Missing LiveKit credentials or token')
      setConnecting(false)
      return
    }

    let isSubscribed = true

    // Note: adaptiveStream: false is critical to prevent pausing video tracks when browser tabs lose focus
    const currentRoom = new Room({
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

    roomRef.current = currentRoom

    const updateAllTracks = () => {
      if (!isSubscribed) return
      const trackList: TrackInfo[] = []

      // Local tracks
      currentRoom.localParticipant.trackPublications.forEach((pub) => {
        if (pub.track) {
          const meta = getParticipantMeta(currentRoom.localParticipant)
          trackList.push({
            participantIdentity: currentRoom.localParticipant.identity,
            participantName: currentRoom.localParticipant.name || 'You',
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
      currentRoom.remoteParticipants.forEach((p) => {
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
      setParticipants([currentRoom.localParticipant, ...Array.from(currentRoom.remoteParticipants.values())])
    }

    // Set up listeners
    currentRoom
      .on(RoomEvent.Connected, () => {
        if (!isSubscribed) return
        setConnecting(false)
        setConnectionState('connected')
        setRoom(currentRoom)
        updateAllTracks()

        // Enable camera & mic by default
        void currentRoom.localParticipant.setMicrophoneEnabled(true).catch(() => setIsMicEnabled(false))
        void currentRoom.localParticipant.setCameraEnabled(true).catch(() => setIsCameraEnabled(false))
      })
      .on(RoomEvent.Reconnecting, () => {
        if (isSubscribed) setConnectionState('reconnecting')
      })
      .on(RoomEvent.Reconnected, () => {
        if (isSubscribed) {
          setConnectionState('connected')
          updateAllTracks()
        }
      })
      .on(RoomEvent.Disconnected, () => {
        if (isSubscribed) {
          setConnectionState('disconnected')
          onLeaveRef.current()
        }
      })
      .on(RoomEvent.TrackSubscribed, (track: Track) => {
        // Automatically attach remote audio tracks
        if (track.kind === Track.Kind.Audio) {
          const audioElement = track.attach()
          audioElement.style.display = 'none'
          document.body.appendChild(audioElement)
        }
        updateAllTracks()
      })
      .on(RoomEvent.TrackUnsubscribed, (track: Track) => {
        track.detach()
        updateAllTracks()
      })
      .on(RoomEvent.LocalTrackPublished, updateAllTracks)
      .on(RoomEvent.LocalTrackUnpublished, updateAllTracks)
      .on(RoomEvent.ParticipantConnected, updateAllTracks)
      .on(RoomEvent.ParticipantDisconnected, (participant: RemoteParticipant) => {
        updateAllTracks()
        // Clean up raised hands if participant left
        setRaisedHands((prev) => {
          if (!prev[participant.identity]) return prev
          const next = { ...prev }
          delete next[participant.identity]
          return next
        })
      })
      .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        if (isSubscribed) {
          setActiveSpeakerIds(speakers.map((s) => s.identity))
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
            setActiveReactions((prev) => [...prev, { id: reactionId, participantIdentity: identity, emoji: data.emoji }])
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
                const next = { ...prev }
                delete next[identity]
                return next
              })
            }
          } else if (data.type === 'host_mute_all') {
            // Mute local mic if not host
            if (!connectionInfo.isHost) {
              void currentRoom.localParticipant.setMicrophoneEnabled(false)
              setIsMicEnabled(false)
            }
          }
        } catch {
          // Ignore non-json data
        }
      })

    // Connect to LiveKit room
    currentRoom
      .connect(connectionInfo.url, connectionInfo.token)
      .catch((err: unknown) => {
        if (!isSubscribed) return
        const msg = err instanceof Error ? err.message : String(err)
        setConnectionError(`Could not connect to LiveKit meeting: ${msg}`)
        setConnecting(false)
      })

    // Load initial chat history if meeting ID exists
    if (meeting?.id) {
      void fetchMeetingMessages(meeting.id).then((msgs) => {
        if (!isSubscribed) return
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

    return () => {
      isSubscribed = false
      roomRef.current = null
      currentRoom.disconnect()
    }
  }, [connectionInfo.token, connectionInfo.url, getParticipantMeta, meeting?.id, connectionInfo.isHost])

  // Scroll chat to bottom
  useEffect(() => {
    if (showChat) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, showChat])

  // Clear unread chat badge when opening chat drawer
  useEffect(() => {
    if (showChat) {
      setUnreadChatCount(0)
    }
  }, [showChat])

  // Toggle Microphone
  const toggleMic = async () => {
    if (!room) return
    const nextState = !isMicEnabled
    try {
      await room.localParticipant.setMicrophoneEnabled(nextState)
      setIsMicEnabled(nextState)
    } catch {
      // Non-fatal
    }
  }

  // Toggle Camera
  const toggleCamera = async () => {
    if (!room) return
    const nextState = !isCameraEnabled
    try {
      await room.localParticipant.setCameraEnabled(nextState)
      setIsCameraEnabled(nextState)
    } catch {
      // Non-fatal
    }
  }

  // Toggle Screen Share
  const toggleScreenShare = async () => {
    if (!room) return
    const nextState = !isScreenSharing
    try {
      await room.localParticipant.setScreenShareEnabled(nextState)
      setIsScreenSharing(nextState)
    } catch {
      // User cancelled browser picker or error
      setIsScreenSharing(false)
    }
  }

  // Toggle Hand Raise (✋)
  const toggleHandRaise = async () => {
    if (!room || !user) return
    const next = !isHandRaised
    setIsHandRaised(next)

    if (next) {
      setRaisedHands((prev) => ({
        ...prev,
        [room.localParticipant.identity]: { name: 'You', timestamp: Date.now() },
      }))
    } else {
      setRaisedHands((prev) => {
        const copy = { ...prev }
        delete copy[room.localParticipant.identity]
        return copy
      })
    }

    try {
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: 'hand_raise',
          senderId: room.localParticipant.identity,
          name: room.localParticipant.name || 'You',
          raised: next,
        }),
      )
      await room.localParticipant.publishData(payload, { reliable: true })
    } catch {
      // Non-fatal
    }
  }

  // Send Floating Emoji Reaction
  const handleSendReaction = async (emoji: string) => {
    if (!room || !user) return
    setShowReactionsMenu(false)

    const reactionId = Math.random().toString(36).substring(2, 9)
    setActiveReactions((prev) => [
      ...prev,
      { id: reactionId, participantIdentity: room.localParticipant.identity, emoji },
    ])
    setTimeout(() => {
      setActiveReactions((prev) => prev.filter((r) => r.id !== reactionId))
    }, 3500)

    try {
      const payload = new TextEncoder().encode(
        JSON.stringify({
          type: 'reaction',
          senderId: room.localParticipant.identity,
          emoji,
        }),
      )
      await room.localParticipant.publishData(payload, { reliable: false })
    } catch {
      // Non-fatal
    }
  }

  // Host Control: Mute All Participants
  const handleHostMuteAll = async () => {
    if (!room || !isHost) return
    if (!window.confirm('Mute microphone for all participants?')) return

    try {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'host_mute_all' }))
      await room.localParticipant.publishData(payload, { reliable: true })
    } catch {
      // Non-fatal
    }
  }

  // Send in-meeting chat message
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!messageInput.trim() || !room || !user) return

    const content = messageInput.trim()
    setMessageInput('')

    const meta = getParticipantMeta(room.localParticipant)
    const msgObj: ChatMessage = {
      id: Math.random().toString(36).substring(2, 9),
      senderId: user.id,
      senderName: room.localParticipant.name || 'You',
      senderMemberId: meta.member_id || '',
      avatarUrl: meta.avatar_url || null,
      content,
      timestamp: new Date().toISOString(),
    }

    // 1. Add locally
    setChatMessages((prev) => [...prev, msgObj])

    // 2. Broadcast via LiveKit Data Channel
    try {
      const payload = new TextEncoder().encode(JSON.stringify({ type: 'chat', ...msgObj }))
      await room.localParticipant.publishData(payload, { reliable: true })
    } catch {
      // Non-fatal
    }

    // 3. Persist to Supabase if meeting ID exists
    if (meeting?.id) {
      void sendMeetingMessage(meeting.id, user.id, content)
    }
  }

  // Host Controls: End Meeting for Everyone
  const handleEndMeetingForAll = async () => {
    if (!window.confirm('Are you sure you want to end this meeting for all participants?')) return
    if (meeting?.id) {
      await endMeetingRoom(meeting.id, roomName)
    }
    room?.disconnect()
    onLeave()
  }

  // Host Controls: Kick Participant
  const handleKickParticipant = async (identity: string) => {
    if (!window.confirm('Remove this participant from the meeting?')) return
    await kickParticipant(roomName, identity)
  }

  // Host Controls: Toggle Room Lock
  const handleToggleLock = async () => {
    const next = !isLocked
    setIsLocked(next)
    if (meeting?.id) {
      await toggleMeetingLock(meeting.id, next)
    }
  }

  // Separate screen shares and camera video tracks
  const screenShareTracks = tracks.filter((t) => t.source === Track.Source.ScreenShare)
  const videoTracks = tracks.filter((t) => t.source === Track.Source.Camera)

  // Speaker mode: determine the hero participant
  const heroTrack = useMemo(() => {
    if (screenShareTracks.length > 0) {
      return screenShareTracks[0]
    }
    if (pinnedParticipantId) {
      const pinned = videoTracks.find((t) => t.participantIdentity === pinnedParticipantId)
      if (pinned) return pinned
    }
    if (activeSpeakerIds.length > 0) {
      const speaker = videoTracks.find((t) => t.participantIdentity === activeSpeakerIds[0])
      if (speaker) return speaker
    }
    return videoTracks[0] || null
  }, [screenShareTracks, pinnedParticipantId, videoTracks, activeSpeakerIds])

  if (connecting) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center">
        <div className="w-16 h-16 rounded-full border-4 border-violet-500/20 border-t-violet-500 animate-spin mb-4" />
        <h3 className="text-base font-bold text-slate-800 dark:text-white">Connecting to video room...</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Securing LiveKit WebRTC media pipeline & audio/video streams
        </p>
      </div>
    )
  }

  if (connectionError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-8 text-center max-w-md mx-auto">
        <div className="w-14 h-14 rounded-2xl bg-rose-500/20 text-rose-500 flex items-center justify-center mb-4">
          <PhoneOff className="w-7 h-7" />
        </div>
        <h3 className="text-base font-bold text-slate-900 dark:text-white">Unable to join meeting</h3>
        <p className="text-xs text-rose-500 mt-1 mb-6">{connectionError}</p>
        <button
          type="button"
          onClick={onLeave}
          className="px-5 py-2.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white transition-colors"
        >
          Return to Meetings Hub
        </button>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className={`relative flex flex-col rounded-3xl overflow-hidden border border-white/20 shadow-2xl backdrop-blur-2xl bg-[#080b14]/95 transition-all ${
        isFullscreen ? 'h-screen w-screen rounded-none border-none' : 'h-[calc(100vh-6.5rem)]'
      }`}
    >
      {/* Top Meeting Header Bar */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/15 bg-black/40 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-violet-600/30 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {meeting?.title || 'Team Video Meeting'}
              </h2>
              <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white animate-pulse">
                <span className="w-1.5 h-1.5 rounded-full bg-white" />
                LIVE
              </span>
              {/* Connection state pill */}
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  connectionState === 'connected'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : connectionState === 'reconnecting'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 animate-pulse'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    connectionState === 'connected'
                      ? 'bg-emerald-400'
                      : connectionState === 'reconnecting'
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                />
                {connectionState === 'connected'
                  ? 'Connected'
                  : connectionState === 'reconnecting'
                  ? 'Reconnecting...'
                  : 'Disconnected'}
              </span>
              {isLocked && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/25 border border-amber-400/30 text-amber-200 inline-flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" /> Locked
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate font-mono">
              Room ID: {roomName} • {participants.length} connected
            </p>
          </div>
        </div>

        {/* Top Right Actions */}
        <div className="flex items-center gap-2">
          {/* Layout Mode Toggle: Grid vs Speaker */}
          <button
            type="button"
            onClick={() => setLayoutMode((m) => (m === 'grid' ? 'speaker' : 'grid'))}
            className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
              layoutMode === 'speaker'
                ? 'bg-cyan-600/30 text-cyan-200 border-cyan-400/50'
                : 'bg-white/10 hover:bg-white/15 text-slate-200 border-white/15'
            }`}
            title={layoutMode === 'grid' ? 'Switch to Speaker View' : 'Switch to Grid View'}
          >
            {layoutMode === 'grid' ? <Layout className="w-4 h-4" /> : <Grid className="w-4 h-4" />}
            <span className="hidden md:inline">{layoutMode === 'grid' ? 'Speaker View' : 'Grid View'}</span>
          </button>

          {/* Fullscreen Button */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-slate-200 border border-white/15 transition-all"
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>

          {/* Host Controls Button */}
          {isHost && (
            <button
              type="button"
              onClick={() => {
                setShowHostControls((s) => !s)
                setShowParticipants(false)
                setShowChat(false)
              }}
              className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                showHostControls
                  ? 'bg-violet-600 text-white border-violet-400'
                  : 'bg-white/10 hover:bg-white/15 text-slate-200 border-white/15'
              }`}
              title="Host Settings"
            >
              <Shield className="w-4 h-4" />
              <span className="hidden sm:inline">Host</span>
            </button>
          )}

          {/* Participants Button */}
          <button
            type="button"
            onClick={() => {
              setShowParticipants((s) => !s)
              setShowChat(false)
              setShowHostControls(false)
            }}
            className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
              showParticipants
                ? 'bg-violet-600 text-white border-violet-400'
                : 'bg-white/10 hover:bg-white/15 text-slate-200 border-white/15'
            }`}
            title="Participants"
          >
            <Users className="w-4 h-4" />
            <span className="hidden sm:inline">{participants.length}</span>
          </button>

          {/* Chat Button */}
          <button
            type="button"
            onClick={() => {
              setShowChat((s) => !s)
              setShowParticipants(false)
              setShowHostControls(false)
            }}
            className={`relative p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
              showChat
                ? 'bg-violet-600 text-white border-violet-400'
                : 'bg-white/10 hover:bg-white/15 text-slate-200 border-white/15'
            }`}
            title="In-meeting Chat"
          >
            <MessageSquare className="w-4 h-4" />
            <span className="hidden sm:inline">Chat</span>
            {unreadChatCount > 0 && !showChat && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-rose-500 text-white animate-pulse">
                {unreadChatCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Main Video Viewport & Drawers */}
      <div className="relative flex-1 flex overflow-hidden">
        {/* Video Canvas Container */}
        <div className="flex-1 p-3 sm:p-4 overflow-y-auto flex flex-col justify-center items-center gap-3">
          {/* SPEAKER VIEW MODE */}
          {layoutMode === 'speaker' && heroTrack ? (
            <div className="w-full h-full flex flex-col gap-3">
              {/* Hero Main Stage */}
              <div className="w-full flex-1 rounded-2xl overflow-hidden bg-black/80 border border-white/20 relative shadow-2xl flex items-center justify-center">
                <VideoRenderer track={heroTrack.track} isScreenShare={heroTrack.source === Track.Source.ScreenShare} />

                {/* Hero Badge & Controls */}
                <div className="absolute top-3 left-3 px-3 py-1.5 rounded-xl bg-black/60 backdrop-blur-md border border-white/20 text-xs font-bold text-white flex items-center gap-2">
                  {heroTrack.source === Track.Source.ScreenShare ? (
                    <>
                      <Monitor className="w-3.5 h-3.5 text-cyan-300" />
                      <span className="text-cyan-200">{heroTrack.participantName}&apos;s Screen</span>
                    </>
                  ) : (
                    <>
                      <span>{heroTrack.isLocal ? 'You' : heroTrack.participantName}</span>
                      {heroTrack.participantMemberId && (
                        <span className="text-[10px] text-cyan-300 font-mono">({heroTrack.participantMemberId})</span>
                      )}
                    </>
                  )}
                </div>

                {/* Pin button */}
                <button
                  type="button"
                  onClick={() =>
                    setPinnedParticipantId((prev) =>
                      prev === heroTrack.participantIdentity ? null : heroTrack.participantIdentity,
                    )
                  }
                  className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/20 text-white hover:bg-black/80 transition-all"
                  title={pinnedParticipantId === heroTrack.participantIdentity ? 'Unpin' : 'Pin speaker'}
                >
                  {pinnedParticipantId === heroTrack.participantIdentity ? (
                    <PinOff className="w-4 h-4 text-cyan-300" />
                  ) : (
                    <Pin className="w-4 h-4 text-slate-300" />
                  )}
                </button>
              </div>

              {/* Thumbnail Filmstrip for other participants */}
              {videoTracks.length > 1 && (
                <div className="h-28 grid-flow-col auto-cols-[160px] grid gap-2.5 overflow-x-auto pb-1">
                  {videoTracks
                    .filter((t) => t.participantIdentity !== heroTrack.participantIdentity)
                    .map((item) => {
                      const isSpeaking = activeSpeakerIds.includes(item.participantIdentity)
                      return (
                        <div
                          key={`filmstrip-${item.participantIdentity}`}
                          onClick={() => setPinnedParticipantId(item.participantIdentity)}
                          className={`relative rounded-xl overflow-hidden bg-black/70 border cursor-pointer transition-all ${
                            isSpeaking
                              ? 'border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                              : 'border-white/15 hover:border-white/40'
                          }`}
                        >
                          <VideoRenderer track={item.track} />
                          <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-lg bg-black/70 text-[10px] text-white truncate max-w-[90%]">
                            {item.isLocal ? 'You' : item.participantName}
                          </div>
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          ) : (
            /* GRID VIEW MODE */
            <div className="w-full h-full flex flex-col justify-center gap-3">
              {/* Active Screen Share Hero Tile if active */}
              {screenShareTracks.length > 0 && (
                <div className="w-full flex-1 max-h-[68vh] rounded-2xl overflow-hidden bg-black/80 border border-white/20 relative shadow-2xl">
                  <VideoRenderer track={screenShareTracks[0].track} isScreenShare />
                  <div className="absolute top-3 left-3 px-3 py-1.5 rounded-full bg-black/60 backdrop-blur-md border border-white/20 text-xs font-bold text-cyan-300 flex items-center gap-2">
                    <Monitor className="w-3.5 h-3.5" />
                    <span>{screenShareTracks[0].participantName}&apos;s Screen</span>
                  </div>
                </div>
              )}

              {/* Participant Camera Video Grid */}
              <div
                className={`w-full grid gap-3 ${
                  screenShareTracks.length > 0
                    ? 'h-36 grid-flow-col auto-cols-[180px] overflow-x-auto pb-1'
                    : videoTracks.length <= 1
                    ? 'grid-cols-1 max-w-3xl h-full mx-auto'
                    : videoTracks.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2 max-w-5xl h-full mx-auto'
                    : videoTracks.length <= 4
                    ? 'grid-cols-2 max-w-5xl h-full mx-auto'
                    : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 h-full'
                }`}
              >
                {/* Fallback avatar if no video tracks */}
                {videoTracks.length === 0 && (
                  <div className="flex flex-col items-center justify-center p-8 rounded-3xl bg-white/[0.04] border border-white/10 w-full h-full text-center">
                    <Avatar
                      name={user?.user_metadata?.full_name || 'You'}
                      src={user?.user_metadata?.avatar_url}
                      size="xl"
                    />
                    <p className="mt-4 text-sm font-bold text-white">
                      {user?.user_metadata?.full_name || 'You'} (Camera Off)
                    </p>
                    <p className="text-xs text-slate-400 mt-1">Turn on camera to broadcast video</p>
                  </div>
                )}

                {/* Video Tiles */}
                {videoTracks.map((item) => {
                  const isSpeaking = activeSpeakerIds.includes(item.participantIdentity)
                  const hasHandRaised = Boolean(raisedHands[item.participantIdentity])
                  const itemReactions = activeReactions.filter(
                    (r) => r.participantIdentity === item.participantIdentity,
                  )

                  return (
                    <div
                      key={`${item.participantIdentity}-${item.source}`}
                      className={`relative rounded-2xl overflow-hidden bg-black/70 border transition-all flex items-center justify-center min-h-[140px] group ${
                        hasHandRaised
                          ? 'border-amber-400 ring-2 ring-amber-400/50 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                          : isSpeaking
                          ? 'border-cyan-400 shadow-[0_0_18px_rgba(34,211,238,0.4)]'
                          : 'border-white/15'
                      }`}
                    >
                      <VideoRenderer track={item.track} />

                      {/* Floating Reactions on this Tile */}
                      {itemReactions.length > 0 && (
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
                          {itemReactions.map((r) => (
                            <span
                              key={r.id}
                              className="text-4xl sm:text-5xl animate-bounce drop-shadow-[0_4px_12px_rgba(0,0,0,0.8)]"
                            >
                              {r.emoji}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Hand Raised Badge */}
                      {hasHandRaised && (
                        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-amber-500 text-black font-bold text-xs flex items-center gap-1.5 shadow-lg animate-pulse z-10">
                          <Hand className="w-3.5 h-3.5" />
                          <span>Hand Raised</span>
                        </div>
                      )}

                      {/* Participant Name Badge */}
                      <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-xl bg-black/60 backdrop-blur-md border border-white/20 text-xs text-white font-medium flex items-center gap-1.5 max-w-[85%] truncate z-10">
                        <span className="truncate">
                          {item.isLocal ? 'You' : item.participantName}
                        </span>
                        {item.participantMemberId && (
                          <span className="text-[10px] text-cyan-300 font-mono">
                            ({item.participantMemberId})
                          </span>
                        )}
                      </div>

                      {/* Pin Button */}
                      <button
                        type="button"
                        onClick={() => {
                          setPinnedParticipantId(item.participantIdentity)
                          setLayoutMode('speaker')
                        }}
                        className="absolute top-2.5 left-2.5 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/80"
                        title="Pin this participant"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Drawer: In-Meeting Chat */}
        {showChat && (
          <div className="w-80 sm:w-96 border-l border-white/15 bg-[#0a0d18]/95 backdrop-blur-2xl flex flex-col z-30 animate-modal-in">
            <div className="flex items-center justify-between p-3.5 border-b border-white/15">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-cyan-300" />
                In-Meeting Chat
              </h3>
              <button
                type="button"
                onClick={() => setShowChat(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Messages Scroll Area */}
            <div className="flex-1 p-3 overflow-y-auto space-y-2.5 scrollbar-thin">
              {chatMessages.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-xs">
                  <p>No messages yet.</p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    Send a message to everyone in this meeting.
                  </p>
                </div>
              ) : (
                chatMessages.map((msg) => {
                  const isMe = msg.senderId === user?.id
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
                    >
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="text-[10px] font-bold text-slate-300">
                          {isMe ? 'You' : msg.senderName}
                        </span>
                        {msg.senderMemberId && (
                          <span className="text-[9px] text-cyan-300 font-mono">
                            {msg.senderMemberId}
                          </span>
                        )}
                        <span className="text-[9px] text-slate-500">
                          {new Date(msg.timestamp).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <div
                        className={`px-3 py-2 rounded-2xl text-xs max-w-[85%] break-words ${
                          isMe
                            ? 'bg-gradient-to-r from-violet-600 to-indigo-600 text-white'
                            : 'bg-white/10 text-slate-100 border border-white/10'
                        }`}
                      >
                        {msg.content}
                      </div>
                    </div>
                  )
                })
              )}
              <div ref={chatBottomRef} />
            </div>

            {/* Input Form */}
            <form
              onSubmit={handleSendMessage}
              className="p-3 border-t border-white/15 flex items-center gap-2"
            >
              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 px-3 py-2 rounded-xl text-xs bg-white/10 border border-white/15 text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-violet-400"
              />
              <button
                type="submit"
                disabled={!messageInput.trim()}
                className="p-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white disabled:opacity-40 transition-colors"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        {/* Right Drawer: Participants List */}
        {showParticipants && (
          <div className="w-80 sm:w-96 border-l border-white/15 bg-[#0a0d18]/95 backdrop-blur-2xl flex flex-col z-30 animate-modal-in">
            <div className="flex items-center justify-between p-3.5 border-b border-white/15">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-cyan-300" />
                Participants ({participants.length})
              </h3>
              <button
                type="button"
                onClick={() => setShowParticipants(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 p-3 overflow-y-auto space-y-2">
              {participants.map((p) => {
                const meta = getParticipantMeta(p)
                const isLocal = p.identity === user?.id
                const isParticipantHost = Boolean(meta.is_host)
                const hasHandRaised = Boolean(raisedHands[p.identity])

                return (
                  <div
                    key={p.identity}
                    className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.04] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={p.name || 'Member'}
                        src={meta.avatar_url ?? undefined}
                        size="xs"
                      />
                      <div className="truncate">
                        <div className="flex items-center gap-1.5">
                          <p className="text-xs font-semibold text-white truncate">
                            {p.name || 'Participant'} {isLocal && '(You)'}
                          </p>
                          {hasHandRaised && (
                            <span className="text-amber-400 text-xs" title="Hand Raised">
                              ✋
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {meta.member_id && (
                            <span className="text-[10px] text-cyan-300 font-mono">
                              {meta.member_id}
                            </span>
                          )}
                          {isParticipantHost && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded-md bg-violet-500/30 text-violet-300 font-bold">
                              Host
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Participant actions (for host) */}
                    {isHost && !isLocal && (
                      <button
                        type="button"
                        onClick={() => void handleKickParticipant(p.identity)}
                        title="Remove participant"
                        className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/20 transition-colors"
                      >
                        <UserX className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Right Drawer: Host Controls */}
        {showHostControls && isHost && (
          <div className="w-80 sm:w-96 border-l border-white/15 bg-[#0a0d18]/95 backdrop-blur-2xl flex flex-col z-30 animate-modal-in p-4 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-white/15">
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Shield className="w-4 h-4 text-cyan-300" />
                Host Management
              </h3>
              <button
                type="button"
                onClick={() => setShowHostControls(false)}
                className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {/* Mute All Participants */}
              <div className="p-3 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between">
                <div>
                  <p className="font-semibold text-white">Mute All Participants</p>
                  <p className="text-[11px] text-slate-400">Mutes microphones for all attendees</p>
                </div>
                <button
                  type="button"
                  onClick={handleHostMuteAll}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-white/10 hover:bg-white/20 text-white transition-all flex items-center gap-1.5"
                >
                  <VolumeX className="w-3.5 h-3.5" />
                  <span>Mute All</span>
                </button>
              </div>

              {/* Lock meeting */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                <div>
                  <p className="font-semibold text-white">Lock Meeting</p>
                  <p className="text-[11px] text-slate-400">Prevent new participants from joining</p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleLock}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                    isLocked
                      ? 'bg-amber-500 text-black'
                      : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {isLocked ? 'Locked' : 'Unlocked'}
                </button>
              </div>

              {/* End Meeting for all */}
              <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 space-y-2">
                <p className="font-semibold text-rose-300">End Meeting for Everyone</p>
                <p className="text-[11px] text-rose-400/80">
                  Immediately disconnects all participants and marks this meeting as ended.
                </p>
                <button
                  type="button"
                  onClick={handleEndMeetingForAll}
                  className="w-full py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white transition-colors"
                >
                  End Meeting For All
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating Emoji Reactions Picker Popup */}
      {showReactionsMenu && (
        <div className="absolute bottom-20 left-1/2 -translate-x-1/2 p-2 rounded-2xl bg-[#0f1424]/95 border border-white/20 shadow-2xl backdrop-blur-2xl flex items-center gap-1.5 z-40 animate-modal-in">
          {REACTION_OPTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => handleSendReaction(emoji)}
              className="w-10 h-10 rounded-xl hover:bg-white/15 text-xl flex items-center justify-center transition-transform hover:scale-125"
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Meeting Control Bar */}
      <div className="px-4 py-3 border-t border-white/15 bg-black/60 flex items-center justify-center gap-2 sm:gap-3 z-20 flex-wrap">
        {/* Microphone Toggle */}
        <button
          type="button"
          onClick={toggleMic}
          className={`p-3 rounded-2xl border transition-all ${
            isMicEnabled
              ? 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
              : 'bg-rose-500/20 border-rose-500/50 text-rose-400'
          }`}
          title={isMicEnabled ? 'Mute Microphone' : 'Unmute Microphone'}
        >
          {isMicEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
        </button>

        {/* Camera Toggle */}
        <button
          type="button"
          onClick={toggleCamera}
          className={`p-3 rounded-2xl border transition-all ${
            isCameraEnabled
              ? 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
              : 'bg-rose-500/20 border-rose-500/50 text-rose-400'
          }`}
          title={isCameraEnabled ? 'Turn off camera' : 'Turn on camera'}
        >
          {isCameraEnabled ? <Camera className="w-5 h-5" /> : <CameraOff className="w-5 h-5" />}
        </button>

        {/* Screen Share Toggle */}
        <button
          type="button"
          onClick={toggleScreenShare}
          className={`p-3 rounded-2xl border transition-all ${
            isScreenSharing
              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300 shadow-[0_0_15px_rgba(34,211,238,0.3)]'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
          title={isScreenSharing ? 'Stop sharing screen' : 'Share your screen'}
        >
          {isScreenSharing ? <MonitorOff className="w-5 h-5" /> : <Monitor className="w-5 h-5" />}
        </button>

        {/* Hand Raise Toggle (✋) */}
        <button
          type="button"
          onClick={toggleHandRaise}
          className={`p-3 rounded-2xl border transition-all ${
            isHandRaised
              ? 'bg-amber-500/30 border-amber-400 text-amber-300 shadow-[0_0_15px_rgba(251,191,36,0.4)]'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
          title={isHandRaised ? 'Lower Hand' : 'Raise Hand'}
        >
          <Hand className="w-5 h-5" />
        </button>

        {/* Reactions Picker Toggle */}
        <button
          type="button"
          onClick={() => setShowReactionsMenu((s) => !s)}
          className={`p-3 rounded-2xl border transition-all ${
            showReactionsMenu
              ? 'bg-violet-600/40 border-violet-400 text-violet-200'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
          title="Send Reaction"
        >
          <Smile className="w-5 h-5" />
        </button>

        {/* Leave Meeting (Red button) */}
        <button
          type="button"
          onClick={onLeave}
          className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-rose-600/30 transition-all ml-1 sm:ml-2"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Leave</span>
        </button>
      </div>
    </div>
  )
}

function VideoRenderer({
  track,
  isScreenShare = false,
}: {
  track: Track
  isScreenShare?: boolean
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return

    track.attach(el)

    const tryPlay = () => {
      if (el.paused) {
        el.play().catch(() => {})
      }
    }

    tryPlay()

    // Listen to visibility changes and focus to resume if paused by browser backgrounding
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        tryPlay()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
      track.detach(el)
    }
  }, [track])

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      className={`w-full h-full ${isScreenShare ? 'object-contain' : 'object-cover'}`}
    />
  )
}
