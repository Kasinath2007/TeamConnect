import { useEffect, useRef, useState, useMemo } from 'react'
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
  Minimize2,
  Hand,
  Smile,
  Grid,
  Layout,
  VolumeX,
  Pin,
  PinOff,
  Loader2,
} from 'lucide-react'
import { Track } from 'livekit-client'
import { useAuth } from '../../hooks/useAuth'
import { Avatar } from '../ui'
import { useActiveMeeting } from '../../context/ActiveMeetingContext'

interface LiveKitMeetingRoomProps {
  onLeave?: () => void | Promise<void>
}

interface VendorFullscreenDoc extends Document {
  webkitFullscreenElement?: Element
  mozFullScreenElement?: Element
  msFullscreenElement?: Element
  webkitExitFullscreen?: () => Promise<void>
  mozCancelFullScreen?: () => Promise<void>
  msExitFullscreen?: () => Promise<void>
}

interface VendorFullscreenEl extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void>
  mozRequestFullScreen?: () => Promise<void>
  msRequestFullscreen?: () => Promise<void>
}

const REACTION_OPTIONS = ['👍', '❤️', '👏', '🎉', '😂', '💡', '🔥', '🚀']

export default function LiveKitMeetingRoom({ onLeave }: LiveKitMeetingRoomProps) {
  const { user } = useAuth()
  const {
    activeMeeting,
    activeRoomName,
    connectionState,
    isConnecting,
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
    leaveMeeting,
    endMeetingForAll,
    minimizeMeeting,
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
  } = useActiveMeeting()

  const containerRef = useRef<HTMLDivElement | null>(null)
  const chatBottomRef = useRef<HTMLDivElement | null>(null)

  // Layout mode: 'grid' vs 'speaker'
  const [layoutMode, setLayoutMode] = useState<'grid' | 'speaker'>('grid')
  const [pinnedParticipantId, setPinnedParticipantId] = useState<string | null>(null)

  // Screen share presentation stage state
  const [isPresentationExpanded, setIsPresentationExpanded] = useState(false)
  const [selectedScreenIndex, setSelectedScreenIndex] = useState(0)

  // Fullscreen state: Native + CSS fallback (defaults to immersive CSS fullscreen on start)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [isCssFullscreen, setIsCssFullscreen] = useState(true)

  // Host Controls state
  const [isMutingAll, setIsMutingAll] = useState(false)
  const [muteAllStatus, setMuteAllStatus] = useState<string | null>(null)
  const [hostMuteNotice, setHostMuteNotice] = useState<string | null>(null)

  // Drawers
  const [showChat, setShowChat] = useState(false)
  const [showParticipants, setShowParticipants] = useState(false)
  const [showHostControls, setShowHostControls] = useState(false)
  const [showReactionsMenu, setShowReactionsMenu] = useState(false)
  const [messageInput, setMessageInput] = useState('')

  // Listen for host muted all event
  useEffect(() => {
    const onHostMuted = () => {
      setHostMuteNotice('The meeting host has muted all participants.')
      setTimeout(() => setHostMuteNotice(null), 5000)
    }
    window.addEventListener('meeting:host_muted_all', onHostMuted)
    return () => window.removeEventListener('meeting:host_muted_all', onHostMuted)
  }, [])

  // Auto-request native browser fullscreen on mount when permitted
  useEffect(() => {
    const tryAutoFullscreen = async () => {
      const doc = document as VendorFullscreenDoc
      const activeEl =
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      if (activeEl) {
        setIsFullscreen(true)
        return
      }

      const container = containerRef.current as VendorFullscreenEl | null
      if (!container) return

      try {
        if (container.requestFullscreen) {
          await container.requestFullscreen()
        } else if (container.webkitRequestFullscreen) {
          await container.webkitRequestFullscreen()
        } else if (container.mozRequestFullScreen) {
          await container.mozRequestFullScreen()
        } else if (container.msRequestFullscreen) {
          await container.msRequestFullscreen()
        }
        setIsFullscreen(true)
      } catch {
        // Native fullscreen denied without user gesture; keep immersive CSS mode
        setIsFullscreen(false)
        setIsCssFullscreen(true)
      }
    }

    void tryAutoFullscreen()
  }, [])

  // Fullscreen toggle & listener with vendor prefixes & fallback
  useEffect(() => {
    const handleFullscreenChange = () => {
      const doc = document as VendorFullscreenDoc
      const activeEl =
        doc.fullscreenElement ||
        doc.webkitFullscreenElement ||
        doc.mozFullScreenElement ||
        doc.msFullscreenElement
      const isNowFs = Boolean(activeEl)
      setIsFullscreen(isNowFs)
      // When native fullscreen exits (e.g. user pressed Escape),
      // DO NOT leave meeting or exit immersive layout!
      // isCssFullscreen stays true so the meeting fills the browser viewport.
    }

    document.addEventListener('fullscreenchange', handleFullscreenChange)
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange)
    document.addEventListener('mozfullscreenchange', handleFullscreenChange)
    document.addEventListener('MSFullscreenChange', handleFullscreenChange)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // Stop event propagation so parent views/dialogs do not treat Escape as a back/leave trigger
        e.stopPropagation()

        const doc = document as VendorFullscreenDoc
        const activeEl =
          doc.fullscreenElement ||
          doc.webkitFullscreenElement ||
          doc.mozFullScreenElement ||
          doc.msFullscreenElement

        if (activeEl) {
          try {
            if (doc.exitFullscreen) void doc.exitFullscreen()
            else if (doc.webkitExitFullscreen) void doc.webkitExitFullscreen()
            else if (doc.mozCancelFullScreen) void doc.mozCancelFullScreen()
            else if (doc.msExitFullscreen) void doc.msExitFullscreen()
          } catch {
            // Non-fatal
          }
          setIsFullscreen(false)
        }
        // IMPORTANT: NEVER exit meeting or cancel immersive layout on Escape!
      }
    }
    window.addEventListener('keydown', handleKeyDown, true)

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange)
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange)
      document.removeEventListener('mozfullscreenchange', handleFullscreenChange)
      document.removeEventListener('MSFullscreenChange', handleFullscreenChange)
      window.removeEventListener('keydown', handleKeyDown, true)
    }
  }, [])

  const effectiveFullscreen = isFullscreen || isCssFullscreen

  const handleMuteAll = async () => {
    if (isMutingAll) return
    setIsMutingAll(true)
    setMuteAllStatus(null)
    try {
      await muteAllParticipants()
      setMuteAllStatus('All participants have been muted.')
      setTimeout(() => setMuteAllStatus(null), 4000)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to mute participants'
      setMuteAllStatus(`Error: ${msg}`)
    } finally {
      setIsMutingAll(false)
    }
  }

  // Clear unread count when opening chat
  useEffect(() => {
    if (showChat) {
      clearUnreadChatCount()
    }
  }, [clearUnreadChatCount, showChat])

  // Scroll chat to bottom
  useEffect(() => {
    if (showChat) {
      chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, showChat])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!messageInput.trim()) return
    const content = messageInput.trim()
    setMessageInput('')
    await sendChatMessage(content)
  }

  const handleLeave = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    const doc = document as VendorFullscreenDoc
    const activeEl =
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
    if (activeEl) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen()
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen()
        else if (doc.mozCancelFullScreen) await doc.mozCancelFullScreen()
        else if (doc.msExitFullscreen) await doc.msExitFullscreen()
      } catch {
        // Non-fatal
      }
    }
    setIsFullscreen(false)
    setIsCssFullscreen(false)
    try {
      if (onLeave) {
        await onLeave()
      } else {
        await leaveMeeting()
      }
    } catch (err) {
      console.error('Error leaving meeting:', err)
    }
  }

  const handleEndForAll = async (e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
    }
    if (!window.confirm('Are you sure you want to end this meeting for all participants?')) return
    const doc = document as VendorFullscreenDoc
    const activeEl =
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
    if (activeEl) {
      try {
        if (doc.exitFullscreen) await doc.exitFullscreen()
        else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen()
        else if (doc.mozCancelFullScreen) await doc.mozCancelFullScreen()
        else if (doc.msExitFullscreen) await doc.msExitFullscreen()
      } catch {
        // Non-fatal
      }
    }
    setIsFullscreen(false)
    setIsCssFullscreen(false)
    try {
      await endMeetingForAll()
      if (onLeave) await onLeave()
    } catch (err) {
      console.error('Error ending meeting for all:', err)
    }
  }

  // Separate screen shares and camera video tracks: strictly ensure track.kind === Track.Kind.Video
  const screenShareTracks = useMemo(
    () =>
      tracks.filter(
        (t) =>
          (t.source === Track.Source.ScreenShare || t.source === Track.Source.Unknown) &&
          t.track &&
          t.track.kind === Track.Kind.Video,
      ),
    [tracks],
  )
  const videoTracks = useMemo(
    () =>
      tracks.filter(
        (t) =>
          t.source === Track.Source.Camera &&
          t.track &&
          t.track.kind === Track.Kind.Video,
      ),
    [tracks],
  )

  // Bound selectedScreenIndex when screen shares start, switch, or stop
  useEffect(() => {
    if (selectedScreenIndex >= screenShareTracks.length) {
      setSelectedScreenIndex(Math.max(0, screenShareTracks.length - 1))
    }
  }, [screenShareTracks.length, selectedScreenIndex])

  // Unified participant list ensuring all room participants have tiles (camera on OR off)
  const participantList = useMemo(() => {
    if (participants.length > 0) {
      return participants.map((p) => {
        const isLocal = p.identity === user?.id || Boolean('isLocal' in p && p.isLocal)
        const camTrackItem = videoTracks.find((t) => t.participantIdentity === p.identity)
        const isSpeaking = activeSpeakerIds.includes(p.identity)
        const hasHandRaised = Boolean(raisedHands[p.identity])
        const itemReactions = activeReactions.filter((r) => r.participantIdentity === p.identity)
        let memberId = ''
        let avatarUrl: string | undefined
        try {
          if (p.metadata) {
            const parsed = JSON.parse(p.metadata)
            memberId = parsed.member_id || ''
            avatarUrl = parsed.avatar_url
          }
        } catch {
          // ignore
        }
        if (isLocal) {
          memberId = memberId || user?.user_metadata?.member_id || ''
          avatarUrl = avatarUrl || user?.user_metadata?.avatar_url
        }

        return {
          identity: p.identity,
          name: isLocal ? 'You' : p.name || 'Participant',
          memberId,
          avatarUrl,
          isLocal,
          track: camTrackItem?.track || null,
          isMicrophoneEnabled: p.isMicrophoneEnabled,
          isSpeaking,
          hasHandRaised,
          reactions: itemReactions,
        }
      })
    }

    // Fallback if participants array is not yet hydrated
    return [
      {
        identity: user?.id || 'me',
        name: 'You',
        memberId: user?.user_metadata?.member_id || '',
        avatarUrl: user?.user_metadata?.avatar_url,
        isLocal: true,
        track: videoTracks.find((t) => t.isLocal)?.track || null,
        isMicrophoneEnabled: isMicEnabled,
        isSpeaking: false,
        hasHandRaised: isHandRaised,
        reactions: activeReactions.filter((r) => r.participantIdentity === (user?.id || 'me')),
      },
    ]
  }, [participants, user, videoTracks, activeSpeakerIds, raisedHands, activeReactions, isMicEnabled, isHandRaised])

  // Speaker mode: determine the hero participant
  const heroParticipant = useMemo(() => {
    if (pinnedParticipantId) {
      const pinned = participantList.find((p) => p.identity === pinnedParticipantId)
      if (pinned) return pinned
    }
    if (activeSpeakerIds.length > 0) {
      const speaker = participantList.find((p) => p.identity === activeSpeakerIds[0])
      if (speaker) return speaker
    }
    return participantList[0] || null
  }, [pinnedParticipantId, activeSpeakerIds, participantList])

  if (isConnecting) {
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
          onClick={handleLeave}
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
      className={`flex flex-col overflow-hidden text-white transition-all ${
        effectiveFullscreen
          ? 'fixed inset-0 z-[100] h-screen w-screen rounded-none border-none bg-[#07090e]'
          : 'relative w-full h-[calc(100vh-8.5rem)] rounded-3xl border border-white/20 shadow-2xl backdrop-blur-2xl bg-[#080b14]/95'
      }`}
    >
      {/* Floating Host Mute Notice */}
      {hostMuteNotice && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 px-4 py-2 rounded-2xl bg-black/90 backdrop-blur-xl border border-amber-400/60 text-amber-200 text-xs font-semibold flex items-center gap-2 shadow-2xl z-50 animate-fade-in">
          <VolumeX className="w-4 h-4 text-amber-400 animate-pulse" />
          <span>{hostMuteNotice}</span>
        </div>
      )}

      {/* Top Meeting Header Bar */}
      <div className="flex items-center justify-between px-4 sm:px-6 py-3 border-b border-white/15 bg-black/40 z-20">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-violet-600/30 border border-violet-400/40 flex items-center justify-center text-violet-300 shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                {activeMeeting?.title || 'Team Video Meeting'}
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
              Room ID: {activeRoomName} • {participants.length} connected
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

          {/* Minimize Meeting Button (Browse Website) */}
          <button
            type="button"
            onClick={minimizeMeeting}
            className="p-2 rounded-xl text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-400/30 transition-all flex items-center gap-1.5"
            title="Minimize Meeting (Browse Website freely while in call)"
          >
            <Minimize2 className="w-4 h-4 text-amber-300" />
            <span className="hidden sm:inline">Minimize</span>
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
        <div className="flex-1 p-2 sm:p-3 overflow-hidden flex flex-col justify-center items-center gap-2 min-h-0">
          {/* SCREEN SHARING ACTIVE: DEDICATED PRESENTATION STAGE (GOOGLE MEET STYLE) */}
          {screenShareTracks.length > 0 ? (
            <div className="w-full h-full flex flex-col lg:flex-row gap-2.5 min-h-0 overflow-hidden">
              {/* Presentation Main Canvas - CENTER STAGE */}
              <div className="flex-1 min-w-0 h-full min-h-0 rounded-2xl overflow-hidden bg-black border border-white/20 relative shadow-2xl flex items-center justify-center transition-all duration-300">
                {/* Active Screen Video */}
                {(() => {
                  const currentScreen = screenShareTracks[selectedScreenIndex] || screenShareTracks[0]
                  return (
                    <div className="w-full h-full flex items-center justify-center bg-black overflow-hidden relative">
                      <VideoRenderer track={currentScreen.track} isScreenShare />

                      {/* Presentation Overlay Header */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none z-20">
                        {/* Sharer identity pill */}
                        <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-black/80 backdrop-blur-md border border-white/20 text-xs font-bold text-white flex items-center gap-2 shadow-xl">
                          <Monitor className="w-4 h-4 text-cyan-400 animate-pulse" />
                          <span className="text-cyan-200">
                            {currentScreen.isLocal
                              ? 'You are presenting to everyone'
                              : `${currentScreen.participantName} is presenting`}
                          </span>
                          {currentScreen.participantMemberId && (
                            <span className="text-[10px] text-cyan-300 font-mono">
                              ({currentScreen.participantMemberId})
                            </span>
                          )}
                          {currentScreen.isLocal && (
                            <button
                              type="button"
                              onClick={() => void toggleScreenShare()}
                              className="ml-2 px-2.5 py-0.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold transition-colors shadow"
                            >
                              Stop Sharing
                            </button>
                          )}
                        </div>

                        {/* Top Right Controls: Multi-screen tabs + Expand/Minimize button */}
                        <div className="pointer-events-auto flex items-center gap-2">
                          {screenShareTracks.length > 1 && (
                            <div className="flex items-center gap-1 bg-black/80 backdrop-blur-md border border-white/20 p-1 rounded-xl">
                              {screenShareTracks.map((st, idx) => (
                                <button
                                  key={st.publication.trackSid || idx}
                                  type="button"
                                  onClick={() => setSelectedScreenIndex(idx)}
                                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all ${
                                    selectedScreenIndex === idx
                                      ? 'bg-cyan-500 text-black'
                                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                                  }`}
                                >
                                  Screen {idx + 1}
                                </button>
                              ))}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => setIsPresentationExpanded((prev) => !prev)}
                            className="p-2 rounded-xl bg-black/80 backdrop-blur-md border border-white/20 text-white hover:bg-black/95 hover:border-cyan-400 transition-all shadow-xl flex items-center gap-1.5 text-xs font-semibold"
                            title={isPresentationExpanded ? 'Show Participants Strip' : 'Hide Participants (Maximize Presentation)'}
                          >
                            {isPresentationExpanded ? (
                              <>
                                <Minimize className="w-4 h-4 text-cyan-300" />
                                <span className="hidden sm:inline">Normal</span>
                              </>
                            ) : (
                              <>
                                <Maximize className="w-4 h-4 text-slate-200" />
                                <span className="hidden sm:inline">Maximize</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  )
                })()}
              </div>

              {/* Participant Feeds Strip:
                  - On desktop (lg+): vertical strip on the RIGHT side
                  - On smaller screens (< lg): horizontal strip on the BOTTOM */}
              {!isPresentationExpanded && (
                <div
                  className="w-full shrink-0 transition-all duration-300 flex lg:flex-col items-center gap-2.5 overflow-x-auto lg:overflow-x-hidden lg:overflow-y-auto pb-1 px-1 scrollbar-thin h-28 sm:h-32 lg:h-full lg:w-56 xl:w-64"
                >
                  {participantList.map((item) => (
                    <div
                      key={`strip-${item.identity}`}
                      className="w-36 sm:w-44 lg:w-full h-full lg:h-36 shrink-0 relative rounded-xl overflow-hidden bg-black/70 border transition-all flex items-center justify-center group"
                    >
                      {item.track ? (
                        <VideoRenderer track={item.track} />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-2 bg-gradient-to-b from-slate-900/80 to-[#0b1021]/80 select-none">
                          <Avatar name={item.name} src={item.avatarUrl} size="md" />
                          <span className="text-[11px] font-semibold text-slate-300 mt-1 truncate max-w-[90%]">
                            {item.name}
                          </span>
                        </div>
                      )}

                      {/* Floating reactions */}
                      {item.reactions.length > 0 && (
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                          {item.reactions.map((r) => (
                            <span key={r.id} className="text-3xl animate-bounce">
                              {r.emoji}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Hand raised badge */}
                      {item.hasHandRaised && (
                        <div className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-lg bg-amber-500 text-black font-bold text-[9px] flex items-center gap-1 shadow">
                          <Hand className="w-2.5 h-2.5" />
                          <span>Raised</span>
                        </div>
                      )}

                      {/* Participant name & mic status badge */}
                      <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-lg bg-black/75 backdrop-blur-md border border-white/20 text-[10px] text-white truncate max-w-[90%] flex items-center gap-1">
                        {!item.isMicrophoneEnabled ? (
                          <MicOff className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                        ) : (
                          <Mic className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                        )}
                        <span className="truncate">{item.name}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : layoutMode === 'speaker' && heroParticipant ? (
            <div className="w-full h-full flex flex-col gap-3">
              {/* Hero Main Stage */}
              <div className="w-full flex-1 rounded-2xl overflow-hidden bg-black/80 border border-white/20 relative shadow-2xl flex items-center justify-center">
                {heroParticipant.track ? (
                  <VideoRenderer track={heroParticipant.track} />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-b from-slate-900/90 to-[#0b1021]/90 text-center select-none">
                    <Avatar name={heroParticipant.name} src={heroParticipant.avatarUrl} size="xl" />
                    <span className="text-base font-bold text-white mt-3 truncate max-w-[80%]">
                      {heroParticipant.name}
                    </span>
                    <span className="text-xs text-slate-400 flex items-center gap-1 mt-1">
                      <CameraOff className="w-3.5 h-3.5 text-slate-400" />
                      Camera off
                    </span>
                  </div>
                )}

                {/* Hero Badge & Controls */}
                <div className="absolute top-3 left-3 px-3 py-1.5 rounded-xl bg-black/70 backdrop-blur-md border border-white/20 text-xs font-bold text-white flex items-center gap-2">
                  {!heroParticipant.isMicrophoneEnabled ? (
                    <MicOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span>{heroParticipant.name}</span>
                  {heroParticipant.memberId && (
                    <span className="text-[10px] text-cyan-300 font-mono">({heroParticipant.memberId})</span>
                  )}
                </div>

                {/* Pin button */}
                <button
                  type="button"
                  onClick={() =>
                    setPinnedParticipantId((prev) =>
                      prev === heroParticipant.identity ? null : heroParticipant.identity,
                    )
                  }
                  className="absolute top-3 right-3 p-2 rounded-xl bg-black/60 backdrop-blur-md border border-white/20 text-white hover:bg-black/80 transition-all"
                  title={pinnedParticipantId === heroParticipant.identity ? 'Unpin' : 'Pin speaker'}
                >
                  {pinnedParticipantId === heroParticipant.identity ? (
                    <PinOff className="w-4 h-4 text-cyan-300" />
                  ) : (
                    <Pin className="w-4 h-4 text-slate-300" />
                  )}
                </button>
              </div>

              {/* Thumbnail Filmstrip for other participants */}
              {participantList.length > 1 && (
                <div className="h-28 grid-flow-col auto-cols-[160px] grid gap-2.5 overflow-x-auto pb-1">
                  {participantList
                    .filter((p) => p.identity !== heroParticipant.identity)
                    .map((item) => {
                      return (
                        <div
                          key={`filmstrip-${item.identity}`}
                          onClick={() => setPinnedParticipantId(item.identity)}
                          className={`relative rounded-xl overflow-hidden bg-black/70 border cursor-pointer transition-all ${
                            item.isSpeaking
                              ? 'border-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.4)]'
                              : 'border-white/15 hover:border-white/40'
                          }`}
                        >
                          {item.track ? (
                            <VideoRenderer track={item.track} />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-2 bg-gradient-to-b from-slate-900/80 to-[#0b1021]/80 select-none">
                              <Avatar name={item.name} src={item.avatarUrl} size="sm" />
                              <span className="text-[10px] font-semibold text-slate-300 mt-1 truncate max-w-[90%]">
                                {item.name}
                              </span>
                            </div>
                          )}
                          <div className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-lg bg-black/75 backdrop-blur-md text-[10px] text-white truncate max-w-[90%] flex items-center gap-1">
                            {!item.isMicrophoneEnabled ? (
                              <MicOff className="w-2.5 h-2.5 text-rose-400 shrink-0" />
                            ) : (
                              <Mic className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                            )}
                            <span className="truncate">{item.name}</span>
                          </div>
                        </div>
                      )
                    })}
                </div>
              )}
            </div>
          ) : (
            /* GRID VIEW MODE */
            <div className="w-full h-full flex flex-col justify-center items-center gap-3">
              <div
                className={`w-full grid gap-3 items-center justify-center ${
                  participantList.length <= 1
                    ? 'grid-cols-1 max-w-4xl h-full mx-auto'
                    : participantList.length === 2
                    ? 'grid-cols-1 sm:grid-cols-2 max-w-6xl h-full mx-auto'
                    : participantList.length <= 4
                    ? 'grid-cols-2 max-w-6xl h-full mx-auto'
                    : participantList.length <= 6
                    ? 'grid-cols-2 sm:grid-cols-3 max-w-7xl h-full mx-auto'
                    : participantList.length <= 9
                    ? 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-3 max-w-7xl h-full mx-auto'
                    : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 max-w-7xl h-full mx-auto'
                }`}
              >
                {/* Participant Video & Avatar Tiles */}
                {participantList.map((item) => {
                  return (
                    <div
                      key={`grid-${item.identity}`}
                      className={`relative rounded-2xl overflow-hidden bg-black/80 border transition-all flex items-center justify-center aspect-video group ${
                        item.hasHandRaised
                          ? 'border-amber-400 ring-2 ring-amber-400/50 shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                          : item.isSpeaking
                          ? 'border-cyan-400 ring-2 ring-cyan-400/50 shadow-[0_0_18px_rgba(34,211,238,0.4)]'
                          : 'border-white/15 hover:border-white/30'
                      }`}
                    >
                      {item.track ? (
                        <VideoRenderer track={item.track} />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-b from-slate-900/90 to-[#0b1021]/90 text-center select-none">
                          <Avatar name={item.name} src={item.avatarUrl} size="lg" />
                          <span className="text-xs font-semibold text-slate-300 mt-2 truncate max-w-[80%]">
                            {item.name}
                          </span>
                          <span className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <CameraOff className="w-3 h-3 text-slate-500" />
                            Camera off
                          </span>
                        </div>
                      )}

                      {/* Floating Reactions on this Tile */}
                      {item.reactions.length > 0 && (
                        <div className="absolute inset-0 pointer-events-none flex items-center justify-center overflow-hidden">
                          {item.reactions.map((r) => (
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
                      {item.hasHandRaised && (
                        <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-amber-500 text-black font-bold text-xs flex items-center gap-1.5 shadow-lg animate-pulse z-10">
                          <Hand className="w-3.5 h-3.5" />
                          <span>Hand Raised</span>
                        </div>
                      )}

                      {/* Participant Name & Mic Status Badge */}
                      <div className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-xl bg-black/75 backdrop-blur-md border border-white/15 text-xs text-white font-medium flex items-center gap-1.5 max-w-[85%] z-10 shadow-lg">
                        {!item.isMicrophoneEnabled ? (
                          <span className="p-0.5 rounded bg-rose-500/20 text-rose-400" title="Microphone muted">
                            <MicOff className="w-3 h-3 text-rose-400" />
                          </span>
                        ) : (
                          <span className="p-0.5 rounded text-emerald-400" title="Microphone active">
                            <Mic className="w-3 h-3 text-emerald-400" />
                          </span>
                        )}
                        <span className="truncate">{item.name}</span>
                        {item.memberId && (
                          <span className="text-[10px] text-cyan-300 font-mono">
                            ({item.memberId})
                          </span>
                        )}
                      </div>

                      {/* Pin Button */}
                      <button
                        type="button"
                        onClick={() => {
                          setPinnedParticipantId(item.identity)
                          setLayoutMode('speaker')
                        }}
                        className="absolute top-2.5 left-2.5 p-1.5 rounded-lg bg-black/60 text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/90 z-10"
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
                const isLocal = p.identity === user?.id
                const hasHandRaised = Boolean(raisedHands[p.identity])

                return (
                  <div
                    key={p.identity}
                    className="flex items-center justify-between p-2.5 rounded-2xl bg-white/[0.04] border border-white/10"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        name={p.name || 'Member'}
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
                      </div>
                    </div>

                    {/* Participant actions (for host) */}
                    {isHost && !isLocal && (
                      <button
                        type="button"
                        onClick={() => void kickParticipant(p.identity)}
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
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-semibold text-white">Mute All Participants</p>
                    <p className="text-[11px] text-slate-400">Server-side mute for all attendees</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleMuteAll}
                    disabled={isMutingAll}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 ${
                      isMutingAll
                        ? 'bg-white/5 text-slate-400 cursor-not-allowed'
                        : 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30'
                    }`}
                  >
                    {isMutingAll ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    <span>{isMutingAll ? 'Muting...' : 'Mute All'}</span>
                  </button>
                </div>
                {muteAllStatus && (
                  <div
                    className={`text-[11px] px-2.5 py-1 rounded-lg ${
                      muteAllStatus.startsWith('Error')
                        ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}
                  >
                    {muteAllStatus}
                  </div>
                )}
              </div>

              {/* Lock meeting */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-white/[0.04] border border-white/10">
                <div>
                  <p className="font-semibold text-white">Lock Meeting</p>
                  <p className="text-[11px] text-slate-400">Prevent new participants from joining</p>
                </div>
                <button
                  type="button"
                  onClick={toggleLock}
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
                  onClick={handleEndForAll}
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
              onClick={() => {
                void sendReaction(emoji)
                setShowReactionsMenu(false)
              }}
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
          onClick={() => void toggleMic()}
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
          onClick={() => void toggleCamera()}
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
          onClick={() => void toggleScreenShare()}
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
          onClick={() => void toggleHandRaise()}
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

        {/* Minimize Button in Bottom Toolbar (Browse Website) */}
        <button
          type="button"
          onClick={minimizeMeeting}
          className="p-3 rounded-2xl border border-amber-400/30 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 transition-all flex items-center justify-center"
          title="Minimize Meeting (Browse Website freely while in call)"
        >
          <Minimize2 className="w-5 h-5 text-amber-300" />
        </button>

        {/* Participants Side Panel Toggle */}
        <button
          type="button"
          onClick={() => {
            setShowParticipants((s) => !s)
            setShowChat(false)
            setShowHostControls(false)
          }}
          className={`p-3 rounded-2xl border transition-all flex items-center gap-1.5 ${
            showParticipants
              ? 'bg-violet-600/40 border-violet-400 text-violet-200 shadow-[0_0_15px_rgba(139,92,246,0.3)]'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
          title="Participants Panel"
        >
          <Users className="w-5 h-5" />
          <span className="text-[11px] font-bold px-1.5 py-0.2 rounded-full bg-white/20 text-white">
            {participants.length}
          </span>
        </button>

        {/* In-meeting Chat Toggle */}
        <button
          type="button"
          onClick={() => {
            setShowChat((s) => !s)
            setShowParticipants(false)
            setShowHostControls(false)
          }}
          className={`relative p-3 rounded-2xl border transition-all flex items-center gap-1.5 ${
            showChat
              ? 'bg-violet-600/40 border-violet-400 text-violet-200 shadow-[0_0_15px_rgba(139,92,246,0.3)]'
              : 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
          }`}
          title="In-meeting Chat"
        >
          <MessageSquare className="w-5 h-5" />
          {unreadChatCount > 0 && !showChat && (
            <span className="absolute -top-1 -right-1 px-1.5 py-0.2 rounded-full text-[9px] font-bold bg-rose-500 text-white animate-pulse">
              {unreadChatCount}
            </span>
          )}
        </button>

        {/* Leave Meeting (Red button) */}
        <button
          type="button"
          onClick={(e) => void handleLeave(e)}
          className="px-5 py-3 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg shadow-rose-600/30 transition-all ml-1 sm:ml-2 cursor-pointer active:scale-95"
          title="Leave Meeting"
        >
          <PhoneOff className="w-4 h-4" />
          <span>Leave</span>
        </button>
      </div>
    </div>
  )
}

export function VideoRenderer({
  track,
  isScreenShare = false,
}: {
  track: Track
  isScreenShare?: boolean
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [hasFrames, setHasFrames] = useState(false)
  const [isMuted, setIsMuted] = useState(track.isMuted)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return

    // Explicitly enforce muted DOM property to prevent browser autoplay blocking
    el.muted = true
    el.defaultMuted = true
    el.playsInline = true
    el.autoplay = true
    el.setAttribute('playsinline', 'true')
    el.setAttribute('webkit-playsinline', 'true')

    track.attach(el)

    if (isScreenShare && track.mediaStreamTrack) {
      try {
        track.mediaStreamTrack.contentHint = 'detail'
      } catch {
        // Non-fatal
      }
    }

    const checkPlay = () => {
      if (el.paused) {
        el.play().catch(() => {})
      }
    }

    const onPlaying = () => {
      setHasFrames(true)
    }

    el.addEventListener('loadeddata', onPlaying)
    el.addEventListener('playing', onPlaying)
    el.addEventListener('canplay', onPlaying)
    el.addEventListener('timeupdate', onPlaying)

    checkPlay()

    const onMuted = () => setIsMuted(true)
    const onUnmuted = () => setIsMuted(false)
    track.on('muted', onMuted)
    track.on('unmuted', onUnmuted)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkPlay()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('focus', handleVisibility)

    return () => {
      el.removeEventListener('loadeddata', onPlaying)
      el.removeEventListener('playing', onPlaying)
      el.removeEventListener('canplay', onPlaying)
      el.removeEventListener('timeupdate', onPlaying)
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('focus', handleVisibility)
      track.off('muted', onMuted)
      track.off('unmuted', onUnmuted)
      track.detach(el)
    }
  }, [track, isScreenShare])

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-black overflow-hidden">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        style={{
          width: '100%',
          height: '100%',
          maxWidth: '100%',
          maxHeight: '100%',
          objectFit: isScreenShare ? 'contain' : 'cover',
          backgroundColor: '#000000',
        }}
      />
      {isScreenShare && (!hasFrames || isMuted) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85 text-white gap-2 z-10 pointer-events-none">
          <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
          <p className="text-xs text-slate-300 font-medium">
            {isMuted ? 'Screen presentation paused' : 'Connecting screen presentation...'}
          </p>
        </div>
      )}
    </div>
  )
}
