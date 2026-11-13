import { useLocation, useNavigate } from 'react-router-dom'
import {
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  PhoneOff,
  Users,
  Video,
} from 'lucide-react'
import { useActiveMeeting } from '../../context/ActiveMeetingContext'

export default function FloatingMeetingBar() {
  const {
    activeMeeting,
    activeRoomName,
    connectionState,
    isMicEnabled,
    isCameraEnabled,
    participants,
    toggleMic,
    toggleCamera,
    leaveMeeting,
  } = useActiveMeeting()

  const location = useLocation()
  const navigate = useNavigate()

  // Only render if a meeting is actively connected and user is NOT on the meetings page
  const isMeetingActive =
    (connectionState === 'connected' || connectionState === 'reconnecting') &&
    Boolean(activeRoomName)
  const isViewingMeetings = location.pathname.startsWith('/meetings')

  if (!isMeetingActive || isViewingMeetings) {
    return null
  }

  const handleReturnToMeeting = () => {
    navigate(`/meetings?room=${activeRoomName}`)
  }

  return (
    <aside
      aria-label="Active video call controls"
      className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-[80] animate-modal-in max-w-[calc(100vw-2rem)]"
    >
      <div className="glass-modal-surface rounded-2xl px-4 py-2.5 border border-white/25 shadow-2xl backdrop-blur-2xl flex items-center gap-3 sm:gap-4 bg-[#0c122c]/95 text-white">
        {/* Left: Meeting Info & Live Indicator */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <div className="w-8 h-8 rounded-xl bg-violet-600/30 border border-violet-400/40 flex items-center justify-center text-violet-300">
              <Video className="w-4 h-4" />
            </div>
            <span
              className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0c122c] ${
                connectionState === 'connected'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-amber-400 animate-ping'
              }`}
            />
          </div>

          <div className="min-w-0 max-w-[130px] sm:max-w-[200px]">
            <p className="text-xs font-bold text-white truncate leading-tight">
              {activeMeeting?.title || 'Active Meeting'}
            </p>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-300 font-mono">
              <span className="flex items-center gap-0.5 text-cyan-300">
                <Users className="w-3 h-3" />
                {participants.length}
              </span>
              <span>•</span>
              <span className={connectionState === 'connected' ? 'text-emerald-300' : 'text-amber-300'}>
                {connectionState === 'connected' ? 'In Call' : 'Reconnecting...'}
              </span>
            </div>
          </div>
        </div>

        {/* Center: Controls (Mic, Camera) */}
        <div className="flex items-center gap-1.5 border-l border-white/15 pl-2.5 sm:pl-3">
          <button
            type="button"
            onClick={() => void toggleMic()}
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

          <button
            type="button"
            onClick={() => void toggleCamera()}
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
        </div>

        {/* Right: Return to Meeting & Leave */}
        <div className="flex items-center gap-1.5 border-l border-white/15 pl-2.5 sm:pl-3">
          <button
            type="button"
            onClick={handleReturnToMeeting}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-violet-600/30 transition-all shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Return</span>
          </button>

          <button
            type="button"
            onClick={leaveMeeting}
            aria-label="Leave meeting"
            className="p-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white transition-colors shadow-md shadow-rose-600/30"
            title="Leave Meeting"
          >
            <PhoneOff className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  )
}
