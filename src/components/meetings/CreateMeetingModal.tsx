import { useEffect, useState, type FormEvent } from 'react'
import {
  Shield,
  Video,
  X,
  Search,
  Check,
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { fetchMemberDirectory, fetchPublicAvailableTeams } from '../../services/teamconnect'
import { createMeeting } from '../../services/meetings'
import { Avatar } from '../ui'
import type { MemberDirectoryItem, PublicTeamOption } from '../../types/database'

interface CreateMeetingModalProps {
  isOpen: boolean
  onClose: () => void
  onMeetingCreated: (meetingId: string, roomName: string) => void
}

export default function CreateMeetingModal({
  isOpen,
  onClose,
  onMeetingCreated,
}: CreateMeetingModalProps) {
  const { user } = useAuth()
  const { theme } = useTheme()
  const isDark = theme === 'dark'

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(() => {
    const d = new Date()
    return d.toISOString().split('T')[0]
  })
  const [time, setTime] = useState(() => {
    const d = new Date(Date.now() + 15 * 60000)
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  })
  const [durationMinutes, setDurationMinutes] = useState(45)
  const [scope, setScope] = useState<'workspace' | 'team' | 'invited_only'>('workspace')
  const [teamId, setTeamId] = useState<string>('')
  const [waitingRoom, setWaitingRoom] = useState(false)

  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [teams, setTeams] = useState<PublicTeamOption[]>([])
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [memberSearch, setMemberSearch] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    let active = true

    Promise.all([fetchMemberDirectory(), fetchPublicAvailableTeams()])
      .then(([mems, tms]: [MemberDirectoryItem[], PublicTeamOption[]]) => {
        if (!active) return
        setMembers(mems.filter((m: MemberDirectoryItem) => m.id !== user?.id))
        setTeams(tms)
      })
      .catch(() => {})

    return () => {
      active = false
    }
  }, [isOpen, user?.id])

  if (!isOpen) return null

  const filteredMembers = members.filter((m) => {
    if (!memberSearch.trim()) return true
    const q = memberSearch.toLowerCase()
    return (
      m.full_name?.toLowerCase().includes(q) ||
      m.member_id?.toLowerCase().includes(q) ||
      m.email?.toLowerCase().includes(q)
    )
  })

  const toggleMemberSelection = (id: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id],
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !user?.id) return
    setError(null)
    setSubmitting(true)

    try {
      const scheduledDateTime = new Date(`${date}T${time}:00`).toISOString()
      const newMeeting = await createMeeting({
        title: title.trim(),
        description: description.trim() || undefined,
        hostId: user.id,
        scheduledStart: scheduledDateTime,
        durationMinutes,
        scope,
        teamId: scope === 'team' && teamId ? teamId : undefined,
        waitingRoomEnabled: waitingRoom,
        inviteeIds: selectedUserIds,
      })

      onMeetingCreated(newMeeting.id, newMeeting.room_name)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-[#050816]/75 backdrop-blur-md transition-opacity"
        onClick={onClose}
      />

      {/* Modal Dialog */}
      <div
        className={`relative w-full max-w-xl rounded-3xl p-5 sm:p-7 border shadow-2xl backdrop-blur-2xl transition-all my-8 ${
          isDark
            ? 'bg-[#0c1020]/95 border-white/20 text-white shadow-[0_28px_80px_rgba(0,0,0,0.95)]'
            : 'bg-white/95 border-slate-200 text-slate-900 shadow-[0_24px_70px_rgba(15,23,42,0.18)]'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-black/10 dark:border-white/15">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-violet-500/25">
              <Video className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold tracking-tight">Schedule Meeting</h2>
              <p className="text-xs text-slate-500 dark:text-slate-300">
                LiveKit video conference with screen share & chat
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-slate-400 hover:text-slate-600 dark:hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-600 dark:text-rose-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Title */}
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Meeting Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Design Review, Sprint Sync, Team Standup"
              className={`w-full px-3.5 py-2.5 rounded-xl text-sm border focus:outline-none focus:ring-2 focus:ring-violet-500 transition-all ${
                isDark
                  ? 'bg-white/5 border-white/15 text-white placeholder-slate-400'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
              }`}
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Description / Agenda
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief agenda or instructions for attendees..."
              className={`w-full px-3.5 py-2.5 rounded-xl text-sm border focus:outline-none focus:ring-2 focus:ring-violet-500 transition-all ${
                isDark
                  ? 'bg-white/5 border-white/15 text-white placeholder-slate-400'
                  : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
              }`}
            />
          </div>

          {/* Date, Time, Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Date
              </label>
              <div className="relative">
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-violet-500 ${
                    isDark
                      ? 'bg-white/5 border-white/15 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Time
              </label>
              <input
                type="time"
                required
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-violet-500 ${
                  isDark
                    ? 'bg-white/5 border-white/15 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Duration
              </label>
              <select
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-violet-500 ${
                  isDark
                    ? 'bg-[#121626] border-white/15 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <option value={15}>15 minutes</option>
                <option value={30}>30 minutes</option>
                <option value={45}>45 minutes</option>
                <option value={60}>1 hour</option>
                <option value={90}>1.5 hours</option>
                <option value={120}>2 hours</option>
              </select>
            </div>
          </div>

          {/* Scope Selection */}
          <div>
            <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
              Access Scope
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'workspace', label: 'Entire Workspace', desc: 'All approved members' },
                { id: 'team', label: 'Team Only', desc: 'Restricted to a team' },
                { id: 'invited_only', label: 'Invited Only', desc: 'Private invitation only' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setScope(opt.id as typeof scope)}
                  className={`p-2.5 rounded-xl border text-left transition-all ${
                    scope === opt.id
                      ? isDark
                        ? 'bg-violet-600/25 border-violet-400 text-white shadow-sm'
                        : 'bg-violet-50 border-violet-500 text-violet-900 shadow-sm'
                      : isDark
                      ? 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                      : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <p className="text-xs font-bold leading-tight">{opt.label}</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-400 mt-0.5">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {/* Team Dropdown if scope === 'team' */}
          {scope === 'team' && (
            <div>
              <label className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Select Team
              </label>
              <select
                required
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-violet-500 ${
                  isDark
                    ? 'bg-[#121626] border-white/15 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-900'
                }`}
              >
                <option value="">Choose a team...</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Waiting Room Toggle */}
          <div className="flex items-center justify-between p-3 rounded-2xl border border-black/10 dark:border-white/10 bg-black/[0.02] dark:bg-white/[0.02]">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-violet-500 dark:text-cyan-300" />
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Enable Waiting Room
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  Host must approve participants before they can enter the video room
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              checked={waitingRoom}
              onChange={(e) => setWaitingRoom(e.target.checked)}
              className="w-4 h-4 rounded text-violet-600 focus:ring-violet-500"
            />
          </div>

          {/* Member Invitations */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Invite Members ({selectedUserIds.length} selected)
              </label>
              {selectedUserIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedUserIds([])}
                  className="text-[11px] text-rose-500 hover:underline"
                >
                  Clear all
                </button>
              )}
            </div>

            {/* Search */}
            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search member by name or ID..."
                className={`w-full pl-8 pr-3 py-1.5 rounded-xl text-xs border focus:outline-none focus:ring-2 focus:ring-violet-500 ${
                  isDark
                    ? 'bg-white/5 border-white/10 text-white placeholder-slate-400'
                    : 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                }`}
              />
            </div>

            {/* Members List */}
            <div className="max-h-36 overflow-y-auto space-y-1 p-1 rounded-xl border border-black/10 dark:border-white/10">
              {filteredMembers.length === 0 ? (
                <p className="text-center py-4 text-[11px] text-slate-400">No members found</p>
              ) : (
                filteredMembers.map((m) => {
                  const isSelected = selectedUserIds.includes(m.id)
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleMemberSelection(m.id)}
                      className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors ${
                        isSelected
                          ? isDark
                            ? 'bg-violet-600/30 text-white'
                            : 'bg-violet-100/70 text-violet-900'
                          : isDark
                          ? 'hover:bg-white/5 text-slate-300'
                          : 'hover:bg-slate-100 text-slate-700'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          name={m.full_name || m.member_id}
                          src={m.avatar_url ?? undefined}
                          size="xs"
                        />
                        <div className="truncate">
                          <p className="text-xs font-semibold truncate leading-tight">
                            {m.full_name || 'Member'}
                          </p>
                          <p className="text-[10px] text-slate-400 dark:text-slate-400 font-mono">
                            {m.member_id}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-violet-600 border-violet-600 text-white'
                            : isDark
                            ? 'border-white/20'
                            : 'border-slate-300'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-black/10 dark:border-white/15">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
                isDark
                  ? 'bg-white/10 hover:bg-white/15 text-slate-200'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !title.trim()}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white shadow-lg shadow-violet-500/30 transition-all disabled:opacity-50"
            >
              {submitting ? 'Creating...' : 'Schedule Meeting'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
