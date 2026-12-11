import { useEffect, useState, useMemo, useCallback, useRef } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Calendar,
  Clock,
  Copy,
  Check,
  Lock,
  Phone,
  PhoneOff,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  Video,
  Sparkles,
  ArrowRight,
  ExternalLink,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useTheme } from '../hooks/useTheme'
import { Avatar, ConfirmDialog } from '../components/ui'
import { SplitReveal } from '../components/animations'
import CreateMeetingModal from '../components/meetings/CreateMeetingModal'
import LiveKitMeetingRoom from '../components/meetings/LiveKitMeetingRoom'
import { useActiveMeeting } from '../context/ActiveMeetingContext'
import {
  fetchMeetings,
  fetchUserMeetingInvitations,
  startInstantMeeting,
  respondToMeetingInvitation,
  endMeetingRoom,
  deleteMeeting,
} from '../services/meetings'
import type { Meeting, MeetingInvitation } from '../types/database'

type MeetingTab = 'live' | 'upcoming' | 'invitations' | 'hosted' | 'history'

interface VendorFullscreenDoc extends Document {
  webkitFullscreenElement?: Element
  mozFullScreenElement?: Element
  msFullscreenElement?: Element
}

interface VendorFullscreenEl extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void>
  mozRequestFullScreen?: () => Promise<void>
  msRequestFullscreen?: () => Promise<void>
}

// Helper to request browser fullscreen safely on user interaction
function requestBrowserFullscreen() {
  try {
    const doc = document as VendorFullscreenDoc
    const el = document.documentElement as VendorFullscreenEl
    const activeEl =
      doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
    if (!activeEl) {
      if (el.requestFullscreen) {
        void el.requestFullscreen().catch(() => {})
      } else if (el.webkitRequestFullscreen) {
        void el.webkitRequestFullscreen().catch(() => {})
      } else if (el.mozRequestFullScreen) {
        void el.mozRequestFullScreen().catch(() => {})
      } else if (el.msRequestFullscreen) {
        void el.msRequestFullscreen().catch(() => {})
      }
    }
  } catch {
    // Non-fatal, falls back to immersive CSS fullscreen
  }
}

export default function Meetings() {
  const { user, profile, role } = useAuth()
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const isAdmin = role === 'admin'
  const navigate = useNavigate()

  const params = useParams<{ roomName?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const roomParam = params.roomName || searchParams.get('room')

  // Meeting Hub state
  const [activeTab, setActiveTab] = useState<MeetingTab>('live')
  const [liveMeetings, setLiveMeetings] = useState<Meeting[]>([])
  const [upcomingMeetings, setUpcomingMeetings] = useState<Meeting[]>([])
  const [allHostedMeetings, setAllHostedMeetings] = useState<Meeting[]>([])
  const [historyMeetings, setHistoryMeetings] = useState<Meeting[]>([])
  const [myInvitations, setMyInvitations] = useState<MeetingInvitation[]>([])

  const [searchQuery, setSearchQuery] = useState('')
  const [quickRoomCode, setQuickRoomCode] = useState('')
  const [isLoading, setIsLoading] = useState(true)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [startingInstant, setStartingInstant] = useState(false)
  const [copiedRoom, setCopiedRoom] = useState<string | null>(null)

  // Active LiveKit Room state from persistent ActiveMeetingContext
  const {
    activeRoomName,
    connectionState,
    isConnecting: meetingConnecting,
    isMinimized,
    joinMeeting,
    leaveMeeting,
  } = useActiveMeeting()

  const [joinError, setJoinError] = useState<string | null>(null)

  // Load all meetings and invitations
  const loadMeetingsData = useCallback(async () => {
    if (!user?.id) return
    try {
      const [meetingsResult, invites] = await Promise.all([
        fetchMeetings(),
        fetchUserMeetingInvitations(user.id),
      ])

      setLiveMeetings(meetingsResult.live)
      setUpcomingMeetings(meetingsResult.upcoming)
      setAllHostedMeetings(
        meetingsResult.hosted.filter((m) => m.host_id === user.id || isAdmin),
      )
      setHistoryMeetings(meetingsResult.history)
      setMyInvitations(invites)
    } catch {
      // Non-fatal
    } finally {
      setIsLoading(false)
      setIsRefreshing(false)
    }
  }, [isAdmin, user?.id])

  useEffect(() => {
    void loadMeetingsData()
  }, [loadMeetingsData])

  // Guard against auto-rejoining a room that the user intentionally left
  const leftRoomRef = useRef<string | null>(null)

  // Join a room when roomParam changes or join is clicked
  const handleJoinRoom = useCallback(
    async (roomName: string, meetingRecord?: Meeting | null) => {
      leftRoomRef.current = null
      requestBrowserFullscreen()
      setSearchParams({ room: roomName })
      await joinMeeting(roomName, meetingRecord)
    },
    [joinMeeting, setSearchParams],
  )

  // Handle URL room param on mount / parameter change
  useEffect(() => {
    if (roomParam && activeRoomName !== roomParam && connectionState === 'idle') {
      if (leftRoomRef.current === roomParam) {
        // User intentionally left this room; do not auto-rejoin
        return
      }
      void handleJoinRoom(roomParam)
    }
  }, [handleJoinRoom, roomParam, activeRoomName, connectionState])

  // Leave active meeting room cleanly: disconnect LiveKit, reset URL, and return to Meetings hub
  const handleLeaveRoom = useCallback(async () => {
    leftRoomRef.current = activeRoomName || roomParam
    setSearchParams({}, { replace: true })
    try {
      await leaveMeeting()
    } finally {
      navigate('/meetings', { replace: true })
      void loadMeetingsData()
    }
  }, [activeRoomName, leaveMeeting, loadMeetingsData, navigate, roomParam, setSearchParams])

  // Start instant meeting
  const handleStartInstant = async () => {
    if (!user?.id || startingInstant) return
    requestBrowserFullscreen()
    setStartingInstant(true)
    try {
      const meeting = await startInstantMeeting(
        user.id,
        `${profile?.full_name || 'Team'} Instant Meeting`,
      )
      await handleJoinRoom(meeting.room_name, meeting)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setJoinError(msg)
    } finally {
      setStartingInstant(false)
    }
  }

  // Copy meeting link
  const copyMeetingLink = (roomName: string) => {
    const url = `${window.location.origin}/meetings?room=${roomName}`
    void navigator.clipboard.writeText(url)
    setCopiedRoom(roomName)
    setTimeout(() => setCopiedRoom(null), 2500)
  }

  // Accept or decline invite
  const handleInvitationResponse = async (invitationId: string, status: 'accepted' | 'declined') => {
    await respondToMeetingInvitation(invitationId, status)
    void loadMeetingsData()
  }

  // Filtered lists
  const filterList = useCallback(
    (list: Meeting[]) => {
      if (!searchQuery.trim()) return list
      const q = searchQuery.toLowerCase()
      return list.filter(
        (m) =>
          m.title.toLowerCase().includes(q) ||
          m.room_name.toLowerCase().includes(q) ||
          m.host?.full_name?.toLowerCase().includes(q) ||
          m.description?.toLowerCase().includes(q),
      )
    },
    [searchQuery],
  )

  const filteredLive = useMemo(() => filterList(liveMeetings), [filterList, liveMeetings])
  const filteredUpcoming = useMemo(() => filterList(upcomingMeetings), [filterList, upcomingMeetings])
  const filteredHosted = useMemo(() => filterList(allHostedMeetings), [filterList, allHostedMeetings])
  const filteredHistory = useMemo(() => filterList(historyMeetings), [filterList, historyMeetings])

  // If in an active connected LiveKit meeting and not minimized, render full meeting room UI
  if (!isMinimized && activeRoomName && (connectionState === 'connected' || connectionState === 'reconnecting' || meetingConnecting)) {
    return <LiveKitMeetingRoom onLeave={handleLeaveRoom} />
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-lg shadow-violet-500/25">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <SplitReveal
                as="h1"
                className="text-xl sm:text-2xl font-bold tracking-tight text-white flex items-center gap-2"
                text="Meetings & Video Calls"
              />
              <p className="text-xs text-slate-400">
                Live conferences, instant peer rooms & scheduled team reviews
              </p>
            </div>
          </div>
        </div>

        {/* Quick Top Actions */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setIsRefreshing(true)
              void loadMeetingsData()
            }}
            disabled={isRefreshing}
            className={`p-2.5 rounded-2xl border transition-colors ${
              isLight
                ? 'bg-[#D5E9FF]/90 hover:bg-[#B9DCFF] border-[#A9CCFF] text-[#172554]'
                : 'bg-white/10 hover:bg-white/15 border-white/15 text-slate-200'
            }`}
            title="Refresh Meetings"
          >
            <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={handleStartInstant}
            disabled={startingInstant}
            className="px-4 py-2.5 rounded-2xl text-xs font-bold bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white shadow-lg shadow-cyan-500/25 flex items-center gap-2 transition-all disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>{startingInstant ? 'Starting...' : 'Instant Meeting'}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2.5 rounded-2xl text-xs font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-lg shadow-violet-500/30 flex items-center gap-2 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Schedule Meeting</span>
          </button>
        </div>
      </div>

      {/* Error banner */}
      {joinError && (
        <div className="p-4 rounded-3xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center justify-between gap-3 animate-fadeIn">
          <span>{joinError}</span>
          <button
            type="button"
            onClick={() => setJoinError(null)}
            className="p-1 rounded-full hover:bg-rose-500/20 text-rose-200"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Quick Launch & Join Hero Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Start Instant Meeting */}
        <div
          className={`rounded-3xl p-5 border shadow-xl relative overflow-hidden group ${
            isLight
              ? 'bg-[linear-gradient(145deg,rgba(185,220,255,0.88)_0%,rgba(213,233,255,0.92)_100%)] border-[#A9CCFF] shadow-[0_14px_30px_-10px_rgba(23,37,84,0.14)]'
              : 'glass-navy border-white/15'
          }`}
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-3 mb-3">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                isLight
                  ? 'bg-cyan-500/20 text-cyan-800 border-cyan-500/45'
                  : 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30'
              }`}
            >
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Instant Meeting
              </h3>
              <p className={`text-[11px] ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                Launch a private room right now
              </p>
            </div>
          </div>
          <p className={`text-xs mb-4 leading-relaxed ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
            Generate an instant video room with live audio, camera & screen sharing.
          </p>
          <button
            type="button"
            onClick={handleStartInstant}
            disabled={startingInstant}
            className={`w-full py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              isLight
                ? 'bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white shadow-md shadow-cyan-500/25'
                : 'bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-cyan-200'
            }`}
          >
            <span>{startingInstant ? 'Launching...' : 'Start Now'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Card 2: Schedule Meeting */}
        <div
          className={`rounded-3xl p-5 border shadow-xl relative overflow-hidden group ${
            isLight
              ? 'bg-[linear-gradient(145deg,rgba(220,213,255,0.9)_0%,rgba(246,213,237,0.92)_100%)] border-[#EAB5DC] shadow-[0_14px_30px_-10px_rgba(233,169,213,0.26)]'
              : 'glass-navy border-white/15'
          }`}
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-violet-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-3 mb-3">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                isLight
                  ? 'bg-pink-500/20 text-purple-800 border-pink-400/45'
                  : 'bg-violet-500/20 text-violet-300 border-violet-400/30'
              }`}
            >
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Schedule Meeting
              </h3>
              <p className={`text-[11px] ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                Set date, time & invite team
              </p>
            </div>
          </div>
          <p className={`text-xs mb-4 leading-relaxed ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
            Notify attendees automatically with calendar reminders and waiting room control.
          </p>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className={`w-full py-2.5 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-2 ${
              isLight
                ? 'bg-gradient-to-r from-violet-600 to-pink-600 hover:from-violet-500 hover:to-pink-500 text-white shadow-md shadow-pink-500/25'
                : 'bg-violet-500/20 hover:bg-violet-500/30 border border-violet-400/40 text-violet-200'
            }`}
          >
            <span>Create Schedule</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Card 3: Join with Room Code */}
        <div
          className={`rounded-3xl p-5 border shadow-xl relative overflow-hidden ${
            isLight
              ? 'bg-[linear-gradient(145deg,rgba(213,233,255,0.9)_0%,rgba(220,213,255,0.92)_100%)] border-[#A9CCFF] shadow-[0_14px_30px_-10px_rgba(23,37,84,0.14)]'
              : 'glass-navy border-white/15'
          }`}
        >
          <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/10 rounded-full blur-2xl pointer-events-none" />
          <div className="flex items-center gap-3 mb-3">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                isLight
                  ? 'bg-blue-500/20 text-blue-800 border-blue-500/45'
                  : 'bg-blue-500/20 text-blue-300 border-blue-400/30'
              }`}
            >
              <Phone className="w-4 h-4" />
            </div>
            <div>
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Join by Room ID
              </h3>
              <p className={`text-[11px] ${isLight ? 'text-slate-700' : 'text-slate-400'}`}>
                Paste code to enter
              </p>
            </div>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (quickRoomCode.trim()) {
                void handleJoinRoom(quickRoomCode.trim())
              }
            }}
            className="space-y-2 mt-4"
          >
            <input
              type="text"
              value={quickRoomCode}
              onChange={(e) => setQuickRoomCode(e.target.value)}
              placeholder="e.g. tc-a1b2-c3d4"
              className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 ${
                isLight
                  ? 'bg-[#D5E9FF]/95 border-[#A9CCFF] text-[#172554] placeholder-[#405477] focus:ring-[#B9DCFF]'
                  : 'bg-white/10 border-white/15 text-white placeholder-slate-400 focus:ring-cyan-300'
              }`}
            />
            <button
              type="submit"
              disabled={!quickRoomCode.trim() || meetingConnecting}
              className={`w-full py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 disabled:opacity-45 ${
                isLight
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-md shadow-blue-500/25'
                  : 'bg-blue-500/25 hover:bg-blue-500/35 border border-blue-400/40 text-blue-200'
              }`}
            >
              <span>{meetingConnecting ? 'Connecting...' : 'Join Meeting'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Tabs and Search Controls */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b ${
          isLight ? 'border-sky-400/40' : 'border-white/10'
        }`}
      >
        {/* Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {[
            { id: 'live', label: 'Live Now', count: liveMeetings.length, dot: true },
            { id: 'upcoming', label: 'Upcoming', count: upcomingMeetings.length },
            { id: 'invitations', label: 'Invitations', count: myInvitations.length },
            { id: 'hosted', label: 'My Hosted', count: allHostedMeetings.length },
            { id: 'history', label: 'History', count: historyMeetings.length },
          ].map((tab) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as MeetingTab)}
                className={`shrink-0 flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
                  isActive
                    ? isLight
                      ? 'bg-gradient-to-r from-sky-500/25 to-pink-500/25 border border-sky-500/60 text-slate-950 shadow-sm'
                      : 'bg-white/20 text-white border border-white/30 shadow-sm'
                    : isLight
                    ? 'text-slate-700 hover:text-slate-950 hover:bg-sky-200/50'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.dot && tab.count > 0 && (
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                )}
                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span
                    className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                      isActive
                        ? isLight
                          ? 'bg-sky-500/25 text-slate-950'
                          : 'bg-white/30 text-white'
                        : isLight
                        ? 'bg-sky-200/75 text-slate-800'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            )
          })}
        </div>

        {/* Search */}
        <div className="relative min-w-[220px]">
          <Search
            className={`w-3.5 h-3.5 absolute left-3 top-2.5 ${
              isLight ? 'text-slate-600' : 'text-slate-400'
            }`}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search meetings..."
            className={`w-full pl-8 pr-3 py-1.5 rounded-xl text-xs border focus:outline-none focus:ring-2 ${
              isLight
                ? 'bg-[#D5E9FF]/95 border-[#A9CCFF] text-[#172554] placeholder-[#405477] focus:ring-[#B9DCFF]'
                : 'bg-white/5 border-white/10 text-white placeholder-slate-400 focus:ring-violet-400'
            }`}
          />
        </div>
      </div>

      {/* Main Tab Content */}
      {isLoading ? (
        <div className="py-20 text-center text-slate-400 text-xs">
          <div className="w-8 h-8 rounded-full border-2 border-violet-500 border-t-transparent animate-spin mx-auto mb-3" />
          Loading video meetings...
        </div>
      ) : (
        <div>
          {/* 1. Live Now Tab */}
          {activeTab === 'live' && (
            <div className="space-y-4">
              {filteredLive.length === 0 ? (
                <EmptyState
                  icon={Video}
                  title="No Live Meetings"
                  description="There are currently no live meetings in progress. Start an instant meeting or join an upcoming one."
                  actionLabel="Start Instant Meeting"
                  onAction={handleStartInstant}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredLive.map((meeting) => (
                    <MeetingCard
                      key={meeting.id}
                      meeting={meeting}
                      currentUserId={user?.id || ''}
                      isAdmin={isAdmin}
                      onJoin={() => handleJoinRoom(meeting.room_name, meeting)}
                      onCopy={() => copyMeetingLink(meeting.room_name)}
                      copied={copiedRoom === meeting.room_name}
                      onRefresh={loadMeetingsData}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 2. Upcoming Tab */}
          {activeTab === 'upcoming' && (
            <div className="space-y-4">
              {filteredUpcoming.length === 0 ? (
                <EmptyState
                  icon={Calendar}
                  title="No Upcoming Meetings"
                  description="You have no meetings scheduled. Create one to sync with your team members."
                  actionLabel="Schedule Meeting"
                  onAction={() => setShowCreateModal(true)}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredUpcoming.map((meeting) => (
                    <MeetingCard
                      key={meeting.id}
                      meeting={meeting}
                      currentUserId={user?.id || ''}
                      isAdmin={isAdmin}
                      onJoin={() => handleJoinRoom(meeting.room_name, meeting)}
                      onCopy={() => copyMeetingLink(meeting.room_name)}
                      copied={copiedRoom === meeting.room_name}
                      onRefresh={loadMeetingsData}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. Invitations Tab */}
          {activeTab === 'invitations' && (
            <div className="space-y-3">
              {myInvitations.length === 0 ? (
                <EmptyState
                  icon={Users}
                  title="No Meeting Invitations"
                  description="You have no pending meeting invitations from other members."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {myInvitations.map((inv) => {
                    const m = inv.meeting
                    if (!m) return null
                    return (
                      <div
                        key={inv.id}
                        className="glass-navy rounded-3xl p-5 border border-white/15 shadow-xl space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-400/30">
                              Invitation: {inv.status.toUpperCase()}
                            </span>
                            <h3 className="text-sm font-bold text-white mt-1.5">{m.title}</h3>
                          </div>
                          <Avatar
                            name={m.host?.full_name || 'Host'}
                            src={m.host?.avatar_url ?? undefined}
                            size="sm"
                          />
                        </div>

                        <p className="text-xs text-slate-300">
                          Hosted by{' '}
                          <span className="font-semibold text-white">
                            {m.host?.full_name || 'Team Member'}
                          </span>{' '}
                          ({m.host?.member_id})
                        </p>

                        <div className="flex items-center gap-3 text-xs text-slate-400">
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-cyan-300" />
                            {new Date(m.scheduled_start).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span>•</span>
                          <span>{m.duration_minutes} min</span>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                          {inv.status === 'invited' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleInvitationResponse(inv.id, 'accepted')}
                                className="flex-1 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                onClick={() => handleInvitationResponse(inv.id, 'declined')}
                                className="px-4 py-2 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-slate-300 transition-colors"
                              >
                                Decline
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            onClick={() => handleJoinRoom(m.room_name, m as unknown as Meeting)}
                            className="flex-1 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white transition-all"
                          >
                            Join Room
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. My Hosted Tab */}
          {activeTab === 'hosted' && (
            <div className="space-y-4">
              {filteredHosted.length === 0 ? (
                <EmptyState
                  icon={Shield}
                  title="No Hosted Meetings"
                  description="Meetings you create and host will appear here."
                  actionLabel="Create Meeting"
                  onAction={() => setShowCreateModal(true)}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredHosted.map((meeting) => (
                    <MeetingCard
                      key={meeting.id}
                      meeting={meeting}
                      currentUserId={user?.id || ''}
                      isAdmin={isAdmin}
                      onJoin={() => handleJoinRoom(meeting.room_name, meeting)}
                      onCopy={() => copyMeetingLink(meeting.room_name)}
                      copied={copiedRoom === meeting.room_name}
                      onRefresh={loadMeetingsData}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 5. History Tab */}
          {activeTab === 'history' && (
            <div className="space-y-4">
              {/* 7-Day Automatic Retention Notice Banner */}
              <div className="p-4 rounded-2xl bg-gradient-to-r from-violet-900/30 via-indigo-900/20 to-purple-900/30 border border-violet-500/30 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-400/30 flex items-center justify-center text-violet-300 shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs sm:text-sm font-bold text-white">7-Day Meeting Retention Policy</h4>
                    <p className="text-[11px] sm:text-xs text-slate-300">
                      Completed meeting history is retained for 7 days and then automatically deleted by the system.
                    </p>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs text-violet-200 font-mono shrink-0">
                  <Sparkles className="w-3.5 h-3.5 text-violet-400" />
                  <span>Auto-cleanup Active</span>
                </div>
              </div>

              {filteredHistory.length === 0 ? (
                <EmptyState
                  icon={Clock}
                  title="No Meeting History"
                  description="Past completed video meetings and conferences will be logged here."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredHistory.map((meeting) => (
                    <MeetingCard
                      key={meeting.id}
                      meeting={meeting}
                      currentUserId={user?.id || ''}
                      isAdmin={isAdmin}
                      onJoin={() => handleJoinRoom(meeting.room_name, meeting)}
                      onCopy={() => copyMeetingLink(meeting.room_name)}
                      copied={copiedRoom === meeting.room_name}
                      onRefresh={loadMeetingsData}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Create / Schedule Modal */}
      <CreateMeetingModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onMeetingCreated={(id, roomName) => {
          void loadMeetingsData()
          void handleJoinRoom(roomName)
        }}
      />
    </div>
  )
}

function MeetingCard({
  meeting,
  currentUserId,
  isAdmin,
  onJoin,
  onCopy,
  copied,
  onRefresh,
}: {
  meeting: Meeting
  currentUserId: string
  isAdmin: boolean
  onJoin: () => void
  onCopy: () => void
  copied: boolean
  onRefresh: () => void
}) {
  const isHost = meeting.host_id === currentUserId || isAdmin
  const isLive = meeting.status === 'live'
  const isEnded = meeting.status === 'ended' || meeting.status === 'cancelled'

  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const [isEndDialogOpen, setIsEndDialogOpen] = useState(false)
  const [isEnding, setIsEnding] = useState(false)

  // 7-day automatic retention calculation for ended meetings
  const endedDate = meeting.ended_at ? new Date(meeting.ended_at) : new Date(meeting.scheduled_start)
  const expirationDate = new Date(endedDate.getTime() + 7 * 24 * 60 * 60 * 1000)
  const msRemaining = expirationDate.getTime() - Date.now()
  const daysRemaining = Math.max(0, Math.ceil(msRemaining / (1000 * 60 * 60 * 24)))

  const handleConfirmEnd = async () => {
    setIsEnding(true)
    try {
      await endMeetingRoom(meeting.id, meeting.room_name)
      setIsEndDialogOpen(false)
      onRefresh()
    } catch (err: unknown) {
      console.error('Failed to end meeting room:', err)
    } finally {
      setIsEnding(false)
    }
  }

  const handleConfirmDelete = async () => {
    setIsDeleting(true)
    setDeleteError(null)
    try {
      await deleteMeeting(meeting.id)
      setIsDeleteDialogOpen(false)
      onRefresh()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to delete meeting'
      setDeleteError(msg)
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <>
      <div className="glass-navy rounded-3xl p-5 border border-white/15 shadow-xl flex flex-col justify-between hover:border-violet-400/40 transition-all group">
        <div>
          {/* Status & Scope Badges */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {isLive ? (
                <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-white" />
                  LIVE NOW
                </span>
              ) : isEnded ? (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/10 text-slate-300">
                  ENDED
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-violet-500/25 border border-violet-400/30 text-violet-300">
                  SCHEDULED
                </span>
              )}

              {isEnded && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold inline-flex items-center gap-1 ${
                    daysRemaining <= 1
                      ? 'bg-rose-500/20 border border-rose-500/40 text-rose-300'
                      : 'bg-violet-500/20 border border-violet-400/30 text-violet-300'
                  }`}
                  title={`Will be deleted on ${expirationDate.toLocaleDateString()}`}
                >
                  <Clock className="w-2.5 h-2.5" />
                  {daysRemaining <= 0 ? 'Deleting today' : daysRemaining === 1 ? '1 day left' : `${daysRemaining} days left`}
                </span>
              )}

              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/5 border border-white/10 text-slate-300">
                {meeting.scope === 'workspace'
                  ? 'Workspace'
                  : meeting.scope === 'team'
                  ? `Team: ${meeting.team?.name || 'Assigned'}`
                  : 'Invited Only'}
              </span>

              {meeting.is_locked && (
                <span className="px-1.5 py-0.5 rounded-full text-[9px] font-bold bg-amber-500/20 text-amber-300 inline-flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" /> Locked
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onCopy}
              title="Copy meeting link"
              className="p-1.5 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          </div>

          {/* Meeting Title & Description */}
          <h3 className="text-base font-bold text-white leading-tight line-clamp-1 mb-1">
            {meeting.title}
          </h3>
          {meeting.description && (
            <p className="text-xs text-slate-300 line-clamp-2 leading-relaxed mb-3">
              {meeting.description}
            </p>
          )}

          {/* Host Info */}
          <div className="flex items-center gap-2.5 my-3 pt-2 border-t border-white/10">
            <Avatar
              name={meeting.host?.full_name || 'Host'}
              src={meeting.host?.avatar_url ?? undefined}
              size="xs"
            />
            <div className="truncate">
              <p className="text-xs font-semibold text-white truncate leading-tight">
                {meeting.host?.full_name || 'Team Member'}
              </p>
              <p className="text-[10px] text-slate-400 font-mono">
                Host ({meeting.host?.member_id || 'TC'})
              </p>
            </div>
          </div>

          {/* Date / Time details */}
          <div className="flex items-center justify-between text-xs text-slate-400 mb-4">
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-cyan-300" />
              <span>
                {new Date(meeting.scheduled_start).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric',
                })}{' '}
                at{' '}
                {new Date(meeting.scheduled_start).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <span className="font-mono text-[11px] text-slate-400">
              {meeting.duration_minutes}m
            </span>
          </div>

          {/* 7-day Retention Info for Ended Meetings */}
          {isEnded && (
            <div className="mb-3 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] flex items-center justify-between text-slate-300">
              <span className="text-slate-400">Auto-deletes on:</span>
              <span className="font-medium text-violet-300 font-mono">
                {expirationDate.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
              </span>
            </div>
          )}

          {deleteError && (
            <p className="mb-2 text-[11px] text-rose-300 bg-rose-500/15 border border-rose-500/30 px-2 py-1 rounded-lg">
              {deleteError}
            </p>
          )}
        </div>

        {/* Action Buttons */}
        {!isEnded ? (
          <div className="flex items-center gap-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={onJoin}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 shadow-md ${
                isLive
                  ? 'bg-gradient-to-r from-rose-500 to-orange-500 hover:from-rose-400 hover:to-orange-400 text-white shadow-rose-500/30'
                  : 'bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-violet-500/25'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>{isLive ? 'Join Live Room' : 'Enter Meeting'}</span>
            </button>

            {isHost && isLive && (
              <button
                type="button"
                onClick={() => setIsEndDialogOpen(true)}
                title="End meeting for all participants"
                className="p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 transition-colors"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            )}

            {isHost && (
              <button
                type="button"
                onClick={() => setIsDeleteDialogOpen(true)}
                title="Delete meeting record"
                className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          isHost && (
            <div className="flex items-center justify-end pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsDeleteDialogOpen(true)}
                title="Delete meeting record"
                className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-xs font-semibold flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Record</span>
              </button>
            </div>
          )
        )}
      </div>

      {/* Delete Meeting Confirmation Dialog (Single intentional flow: Click 1 opens modal, Click 2 confirms) */}
      <ConfirmDialog
        isOpen={isDeleteDialogOpen}
        onClose={() => !isDeleting && setIsDeleteDialogOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete Meeting Record"
        recordLabel={meeting.title}
        description="Are you sure you want to delete this meeting? This permanently removes the meeting record and its invitations from the workspace."
        confirmLabel="Delete Meeting"
        loading={isDeleting}
      />

      {/* End Meeting for All Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isEndDialogOpen}
        onClose={() => !isEnding && setIsEndDialogOpen(false)}
        onConfirm={handleConfirmEnd}
        title="End Meeting For All"
        recordLabel={meeting.title}
        description="Are you sure you want to end this live meeting for all participants? All active attendees will be cleanly disconnected."
        confirmLabel="End Meeting"
        loading={isEnding}
      />
    </>
  )
}

function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
}: {
  icon: React.ComponentType<{ className?: string }>
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
}) {
  const { theme } = useTheme()
  const isLight = theme === 'light'

  return (
    <div
      className={`py-16 px-4 rounded-3xl border text-center max-w-lg mx-auto space-y-3 ${
        isLight
          ? 'bg-[linear-gradient(145deg,rgba(213,233,255,0.9)_0%,rgba(220,213,255,0.88)_50%,rgba(246,213,237,0.9)_100%)] border-[#A9CCFF] shadow-[0_14px_32px_-10px_rgba(23,37,84,0.14)]'
          : 'glass-navy border-white/10'
      }`}
    >
      <div
        className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto ${
          isLight
            ? 'bg-[#B9DCFF]/80 border-[#A9CCFF] text-[#172554]'
            : 'bg-white/5 border-white/10 text-cyan-300'
        }`}
      >
        <Icon className="w-6 h-6" />
      </div>
      <h3 className={`text-sm font-bold ${isLight ? 'text-[#172554]' : 'text-white'}`}>{title}</h3>
      <p className={`text-xs leading-relaxed ${isLight ? 'text-[#405477]' : 'text-slate-400'}`}>
        {description}
      </p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-3 px-4 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-md transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  )
}
