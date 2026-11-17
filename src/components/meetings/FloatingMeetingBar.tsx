import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Camera,
  CameraOff,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Mic,
  MicOff,
  Monitor,
  PhoneOff,
  Users,
  Video,
} from 'lucide-react'
import { Track } from 'livekit-client'
import { useActiveMeeting } from '../../context/ActiveMeetingContext'
import { VideoRenderer } from './LiveKitMeetingRoom'
import { Avatar } from '../ui'

export default function FloatingMeetingBar() {
  const {
    activeMeeting,
    activeRoomName,
    connectionState,
    isMicEnabled,
    isCameraEnabled,
    participants,
    tracks,
    activeSpeakerIds,
    isMinimized,
    toggleMic,
    toggleCamera,
    leaveMeeting,
    restoreMeeting,
  } = useActiveMeeting()

  const location = useLocation()
  const navigate = useNavigate()
  const [isCollapsed, setIsCollapsed] = useState(false)

  // Only render if a meeting is actively connected and (user is NOT on the meetings page OR meeting is minimized)
  const isMeetingActive =
    (connectionState === 'connected' || connectionState === 'reconnecting') &&
    Boolean(activeRoomName)
  const isViewingMeetings = location.pathname.startsWith('/meetings')

  if (!isMeetingActive || (isViewingMeetings && !isMinimized)) {
    return null
  }

  // Restore active meeting to full immersive layout without reconnecting LiveKit
  const handleRestoreMeeting = async () => {
    await restoreMeeting()
    if (!location.pathname.startsWith('/meetings') || location.search !== `?room=${activeRoomName}`) {
      navigate(`/meetings?room=${activeRoomName}`)
    }
  }

  // Find preview track to display in mini window:
  // 1. Active screen share track
  const screenShareTrack = tracks.find(
    (t) => t.source === Track.Source.ScreenShare && t.track && t.track.kind === Track.Kind.Video,
  )

  // 2. Active speaker camera video track
  const activeSpeakerTrack = tracks.find(
    (t) =>
      activeSpeakerIds.includes(t.participantIdentity) &&
      t.source === Track.Source.Camera &&
      t.track &&
      t.track.kind === Track.Kind.Video,
  )

  // 3. Any remote participant camera video track
  const remoteVideoTrack = tracks.find(
    (t) => !t.isLocal && t.source === Track.Source.Camera && t.track && t.track.kind === Track.Kind.Video,
  )

  // 4. Local camera video track
  const localVideoTrack = tracks.find(
    (t) => t.isLocal && t.source === Track.Source.Camera && t.track && t.track.kind === Track.Kind.Video,
  )

  const previewTrackInfo = screenShareTrack || activeSpeakerTrack || remoteVideoTrack || localVideoTrack
  const activeSpeakerName =
    previewTrackInfo?.participantName ||
    participants.find((p) => activeSpeakerIds.includes(p.identity))?.name ||
    'Active Speaker'

  return (
    <aside
      aria-label="Active video call floating window"
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[9999] animate-modal-in w-72 sm:w-80 shadow-2xl rounded-3xl bg-[#090d1f]/95 border border-white/20 overflow-hidden backdrop-blur-2xl text-white transition-all select-none"
    >
      {/* Top Header: Meeting Info, Live Dot & Collapse Toggle */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/15 bg-black/40">
        <div className="flex items-center gap-2 min-w-0">
          <div className="relative shrink-0">
            <div className="w-7 h-7 rounded-xl bg-violet-600/30 border border-violet-400/40 flex items-center justify-center text-violet-300">
              <Video className="w-3.5 h-3.5" />
            </div>
            <span
              className={`absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-[#090d1f] ${
                connectionState === 'connected'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-amber-400 animate-ping'
              }`}
            />
          </div>

          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate leading-tight">
              {activeMeeting?.title || 'Team Video Call'}
            </p>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-300 font-mono">
              <span className="flex items-center gap-0.5 text-cyan-300">
                <Users className="w-2.5 h-2.5" />
                {participants.length}
              </span>
              <span>•</span>
              <span className={connectionState === 'connected' ? 'text-emerald-300' : 'text-amber-300'}>
                {connectionState === 'connected' ? 'In Call' : 'Reconnecting...'}
              </span>
            </div>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsCollapsed((prev) => !prev)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
            title={isCollapsed ? 'Expand Video Preview' : 'Collapse Video Preview'}
          >
            {isCollapsed ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Video Preview Canvas (Google Meet Picture-in-Picture Style) */}
      {!isCollapsed && (
        <div
          onClick={handleRestoreMeeting}
          className="relative h-36 bg-black mx-2.5 my-2 rounded-2xl overflow-hidden border border-white/15 cursor-pointer group shadow-inner flex items-center justify-center"
          title="Click to Restore Active Meeting"
        >
          {previewTrackInfo?.track ? (
            <VideoRenderer
              track={previewTrackInfo.track}
              isScreenShare={Boolean(screenShareTrack)}
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-3 bg-gradient-to-b from-slate-900 to-[#0b1021] text-center">
              <Avatar
                name={activeSpeakerName}
                src={previewTrackInfo?.avatarUrl || undefined}
                size="md"
              />
              <span className="text-[11px] font-semibold text-slate-300 mt-2 truncate max-w-[85%]">
                {activeSpeakerName}
              </span>
              <span className="text-[9px] text-slate-500 font-mono">Camera off</span>
            </div>
          )}

          {/* Status badge in video corner */}
          <div className="absolute top-2 left-2 z-20 pointer-events-none">
            {screenShareTrack ? (
              <span className="px-2 py-0.5 rounded-lg bg-black/80 backdrop-blur-md text-[10px] font-bold text-cyan-300 border border-cyan-400/40 flex items-center gap-1 shadow">
                <Monitor className="w-2.5 h-2.5 animate-pulse text-cyan-400" />
                <span>Presenting</span>
              </span>
            ) : (
              <span className="px-2 py-0.5 rounded-lg bg-black/80 backdrop-blur-md text-[10px] font-medium text-slate-200 border border-white/15 flex items-center gap-1 shadow">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="truncate max-w-[120px]">{previewTrackInfo?.participantName || 'Meeting'}</span>
              </span>
            )}
          </div>

          {/* Hover Overlay: Click to Restore */}
          <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center z-30 pointer-events-none">
            <span className="px-3 py-1.5 rounded-xl bg-violet-600/90 text-white text-xs font-bold flex items-center gap-1.5 shadow-xl">
              <Maximize2 className="w-3.5 h-3.5" />
              Restore Meeting
            </span>
          </div>
        </div>
      )}

      {/* Floating Toolbar Controls */}
      <div className="px-3 py-2.5 border-t border-white/15 bg-black/40 flex items-center gap-2">
        {/* Mic Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void toggleMic()
          }}
          aria-label={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
          className={`p-2 rounded-xl border transition-all ${
            isMicEnabled
              ? 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
              : 'bg-rose-500/25 border-rose-500/50 text-rose-300 shadow-sm'
          }`}
          title={isMicEnabled ? 'Mute Mic' : 'Unmute Mic'}
        >
          {isMicEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
        </button>

        {/* Camera Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void toggleCamera()
          }}
          aria-label={isCameraEnabled ? 'Turn off camera' : 'Turn on camera'}
          className={`p-2 rounded-xl border transition-all ${
            isCameraEnabled
              ? 'bg-white/10 hover:bg-white/20 border-white/20 text-white'
              : 'bg-rose-500/25 border-rose-500/50 text-rose-300 shadow-sm'
          }`}
          title={isCameraEnabled ? 'Turn Off Camera' : 'Turn On Camera'}
        >
          {isCameraEnabled ? <Camera className="w-4 h-4" /> : <CameraOff className="w-4 h-4" />}
        </button>

        {/* Restore Meeting Button */}
        <button
          type="button"
          onClick={handleRestoreMeeting}
          className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 hover:from-violet-500 hover:to-cyan-400 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-lg shadow-violet-600/30 transition-all cursor-pointer"
          title="Restore Active Meeting"
        >
          <Maximize2 className="w-3.5 h-3.5" />
          <span>Restore</span>
        </button>

        {/* Leave Meeting (Red button) */}
        <button
          type="button"
          onClick={async (e) => {
            e.preventDefault()
            e.stopPropagation()
            try {
              await leaveMeeting()
            } finally {
              if (location.pathname.startsWith('/meetings')) {
                navigate('/meetings', { replace: true })
              }
            }
          }}
          aria-label="Leave meeting"
          className="p-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition-colors shadow-md shadow-rose-600/30 cursor-pointer active:scale-95"
          title="Leave Meeting"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
    </aside>
  )
}
