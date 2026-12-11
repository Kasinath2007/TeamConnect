import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Check, Search, Shield, Video, X } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { fetchMemberDirectory, fetchPublicAvailableTeams } from '../../services/teamconnect'
import { createMeeting } from '../../services/meetings'
import { Avatar, Button, Modal } from '../ui'
import type { MemberDirectoryItem, PublicTeamOption } from '../../types/database'

interface CreateMeetingModalProps {
  isOpen: boolean
  onClose: () => void
  onMeetingCreated: (meetingId: string, roomName: string) => void
}

function getDefaultTime(): string {
  const d = new Date(Date.now() + 15 * 60000)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export default function CreateMeetingModal({
  isOpen,
  onClose,
  onMeetingCreated,
}: CreateMeetingModalProps) {
  const { user } = useAuth()
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  const titleId = useId()

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0])
  const [time, setTime] = useState(getDefaultTime)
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
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false)

  const hasUnsavedChanges =
    title.trim() !== '' ||
    description.trim() !== '' ||
    selectedUserIds.length > 0 ||
    scope !== 'workspace' ||
    teamId !== '' ||
    waitingRoom ||
    durationMinutes !== 45

  const onCloseRef = useRef(onClose)
  const submittingRef = useRef(submitting)
  const hasUnsavedRef = useRef(hasUnsavedChanges)
  const discardConfirmRef = useRef(discardConfirmOpen)
  const mouseDownOnBackdropRef = useRef(false)

  onCloseRef.current = onClose
  submittingRef.current = submitting
  hasUnsavedRef.current = hasUnsavedChanges
  discardConfirmRef.current = discardConfirmOpen

  // Fetch directory & teams when opened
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

  // Lock background scroll and bind Escape key once while modal is open
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return

    const prevHtmlOverflow = document.documentElement.style.overflow
    const prevBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || submittingRef.current) return
      // Let the nested discard-confirmation modal handle its own Escape when open
      if (discardConfirmRef.current) return

      event.preventDefault()
      if (hasUnsavedRef.current) {
        setDiscardConfirmOpen(true)
      } else {
        onCloseRef.current()
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      document.documentElement.style.overflow = prevHtmlOverflow
      document.body.style.overflow = prevBodyOverflow
    }
  }, [isOpen])

  if (!isOpen) return null

  const resetForm = () => {
    setTitle('')
    setDescription('')
    setDate(new Date().toISOString().split('T')[0])
    setTime(getDefaultTime())
    setDurationMinutes(45)
    setScope('workspace')
    setTeamId('')
    setWaitingRoom(false)
    setSelectedUserIds([])
    setMemberSearch('')
    setError(null)
    setDiscardConfirmOpen(false)
  }

  const closeImmediately = () => {
    setDiscardConfirmOpen(false)
    onClose()
  }

  const requestSafeClose = () => {
    if (submitting) return
    if (hasUnsavedChanges) {
      setDiscardConfirmOpen(true)
      return
    }
    onClose()
  }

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
    if (!title.trim() || !user?.id || submitting) return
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

      resetForm()
      onMeetingCreated(newMeeting.id, newMeeting.room_name)
      onClose()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const surfaceCls = isDark
    ? 'bg-[linear-gradient(155deg,rgba(13,20,52,0.97)_0%,rgba(8,13,36,0.98)_100%)] border-cyan-300/25 text-white shadow-[0_28px_80px_rgba(2,6,23,0.92),0_0_36px_-12px_rgba(34,211,238,0.28)]'
    : 'bg-[linear-gradient(155deg,rgba(213,233,255,0.96)_0%,rgba(220,213,255,0.95)_54%,rgba(246,213,237,0.96)_100%)] border-[#A9CCFF] text-[#172554] shadow-[0_24px_64px_-12px_rgba(23,37,84,0.22),0_10px_30px_-8px_rgba(233,169,213,0.3)]'

  const dividerBorderCls = isDark ? 'border-white/15' : 'border-[#A9CCFF]'
  const labelCls = isDark ? 'text-slate-100' : 'text-[#172554]'
  const mutedTextCls = isDark ? 'text-slate-300' : 'text-[#405477]'

  const inputCls = isDark
    ? 'bg-[#091029]/90 border-cyan-300/25 text-white placeholder-slate-400 focus:border-cyan-300/75 focus:ring-2 focus:ring-cyan-400/25'
    : 'bg-[#D5E9FF]/90 border-[#A9CCFF] text-[#172554] placeholder-[#405477] focus:bg-[#D5E9FF] focus:border-[#EAB5DC] focus:ring-2 focus:ring-[#B9DCFF]'

  const optionCls = isDark ? 'bg-[#0c1330] text-white' : 'bg-[#D5E9FF] text-[#172554]'

  const modalPortal = (
    <div
      className={`tc-modal-overlay backdrop-blur-md ${
        isDark ? 'bg-[#030614]/82' : 'bg-[#172554]/30'
      }`}
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (mouseDownOnBackdropRef.current && e.target === e.currentTarget) {
          requestSafeClose()
        }
        mouseDownOnBackdropRef.current = false
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-in tc-modal-container max-w-[560px] rounded-3xl border backdrop-blur-2xl transition-colors ${surfaceCls}`}
      >
        {/* Header with aligned top-right Close (X) button */}
        <div
          className={`shrink-0 flex items-center justify-between gap-3 px-5 py-4 sm:px-6 border-b ${dividerBorderCls} ${
            isDark
              ? 'bg-white/[0.04]'
              : 'bg-[linear-gradient(90deg,rgba(185,220,255,0.72)_0%,rgba(220,213,255,0.68)_52%,rgba(246,213,237,0.72)_100%)]'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-600 via-indigo-600 to-cyan-500 flex items-center justify-center text-white shadow-md shadow-indigo-500/30 shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 id={titleId} className="text-base sm:text-lg font-bold tracking-tight truncate">
                Schedule Meeting
              </h2>
              <p className={`text-xs truncate ${mutedTextCls}`}>
                LiveKit video conference with screen share &amp; chat
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={closeImmediately}
            aria-label="Close Schedule Meeting modal"
            title="Close"
            className={`shrink-0 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 ${
              isDark
                ? 'border-white/15 bg-white/[0.06] text-slate-200 hover:text-white hover:bg-white/15 hover:border-cyan-300/45 focus-visible:ring-cyan-300'
                : 'border-[#A9CCFF] bg-[#D5E9FF]/90 text-[#172554] hover:bg-[#F6D5ED] hover:border-[#EAB5DC] focus-visible:ring-[#A9CCFF]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form
          id="create-meeting-form"
          onSubmit={handleSubmit}
          className="flex-1 min-h-0 overflow-y-auto px-5 py-5 sm:px-6 space-y-4"
        >
          {error && (
            <div
              role="alert"
              className={`p-3 rounded-2xl border text-xs font-medium ${
                isDark
                  ? 'bg-rose-500/15 border-rose-400/35 text-rose-200'
                  : 'bg-rose-50 border-rose-200 text-rose-700'
              }`}
            >
              {error}
            </div>
          )}

          {/* Title */}
          <div>
            <label htmlFor="meetingTitle" className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>
              Meeting Title <span className="text-rose-500">*</span>
            </label>
            <input
              id="meetingTitle"
              type="text"
              required
              disabled={submitting}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Design Review, Sprint Sync, Team Standup"
              className={`w-full px-3.5 py-2.5 rounded-xl text-sm border focus:outline-none transition-colors disabled:opacity-60 ${inputCls}`}
            />
          </div>

          {/* Description */}
          <div>
            <label htmlFor="meetingDesc" className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>
              Description / Agenda
            </label>
            <textarea
              id="meetingDesc"
              rows={2}
              disabled={submitting}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief agenda or instructions for attendees..."
              className={`w-full px-3.5 py-2.5 rounded-xl text-sm border focus:outline-none transition-colors disabled:opacity-60 ${inputCls}`}
            />
          </div>

          {/* Date, Time, Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="meetingDate" className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>
                Date
              </label>
              <input
                id="meetingDate"
                type="date"
                required
                disabled={submitting}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none transition-colors disabled:opacity-60 ${inputCls}`}
              />
            </div>

            <div>
              <label htmlFor="meetingTime" className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>
                Time
              </label>
              <input
                id="meetingTime"
                type="time"
                required
                disabled={submitting}
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none transition-colors disabled:opacity-60 ${inputCls}`}
              />
            </div>

            <div>
              <label htmlFor="meetingDuration" className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>
                Duration
              </label>
              <select
                id="meetingDuration"
                disabled={submitting}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none transition-colors disabled:opacity-60 ${inputCls}`}
              >
                <option className={optionCls} value={15}>15 minutes</option>
                <option className={optionCls} value={30}>30 minutes</option>
                <option className={optionCls} value={45}>45 minutes</option>
                <option className={optionCls} value={60}>1 hour</option>
                <option className={optionCls} value={90}>1.5 hours</option>
                <option className={optionCls} value={120}>2 hours</option>
              </select>
            </div>
          </div>

          {/* Access Scope Selection */}
          <div>
            <span className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>Access Scope</span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: 'workspace', label: 'Entire Workspace', desc: 'All approved members' },
                { id: 'team', label: 'Team Only', desc: 'Restricted to a team' },
                { id: 'invited_only', label: 'Invited Only', desc: 'Private invitation only' },
              ].map((opt) => {
                const isSelected = scope === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    onClick={() => setScope(opt.id as typeof scope)}
                    className={`p-2.5 rounded-xl border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                      isSelected
                        ? isDark
                          ? 'bg-gradient-to-br from-cyan-500/20 to-violet-500/25 border-cyan-300/70 text-white shadow-[0_6px_18px_-6px_rgba(34,211,238,0.45)] focus-visible:ring-cyan-300'
                          : 'bg-[linear-gradient(135deg,#B9DCFF_0%,#DCD5FF_52%,#F6D5ED_100%)] border-[#EAB5DC] text-[#172554] shadow-sm focus-visible:ring-[#A9CCFF]'
                        : isDark
                        ? 'bg-white/[0.04] border-white/15 text-slate-200 hover:bg-white/[0.09] hover:border-cyan-300/35 focus-visible:ring-cyan-300'
                        : 'bg-[#D5E9FF]/75 border-[#A9CCFF] text-[#172554] hover:bg-[#B9DCFF]/80 hover:border-[#EAB5DC] focus-visible:ring-[#A9CCFF]'
                    }`}
                  >
                    <p className="text-xs font-bold leading-tight">{opt.label}</p>
                    <p
                      className={`text-[10px] mt-0.5 ${
                        isSelected
                          ? isDark
                            ? 'text-cyan-100'
                            : 'text-indigo-700'
                          : mutedTextCls
                      }`}
                    >
                      {opt.desc}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Team Dropdown if scope === 'team' */}
          {scope === 'team' && (
            <div>
              <label htmlFor="meetingTeam" className={`block text-xs font-semibold mb-1.5 ${labelCls}`}>
                Select Team
              </label>
              <select
                id="meetingTeam"
                required
                disabled={submitting}
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className={`w-full px-3 py-2 rounded-xl text-xs border focus:outline-none transition-colors disabled:opacity-60 ${inputCls}`}
              >
                <option className={optionCls} value="">Choose a team...</option>
                {teams.map((t) => (
                  <option className={optionCls} key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Waiting Room Toggle */}
          <label
            className={`flex items-center justify-between gap-3 p-3 rounded-2xl border cursor-pointer transition-colors ${
              isDark
                ? 'border-cyan-300/20 bg-white/[0.04] hover:bg-white/[0.07]'
                : 'border-[#A9CCFF] bg-[linear-gradient(135deg,rgba(185,220,255,0.65)_0%,rgba(246,213,237,0.65)_100%)] hover:border-[#EAB5DC]'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Shield className={`w-4 h-4 shrink-0 ${isDark ? 'text-cyan-300' : 'text-indigo-600'}`} />
              <div className="min-w-0">
                <p className={`text-xs font-bold ${labelCls}`}>Enable Waiting Room</p>
                <p className={`text-[11px] ${mutedTextCls}`}>
                  Host must approve participants before they can enter the video room
                </p>
              </div>
            </div>
            <input
              type="checkbox"
              disabled={submitting}
              checked={waitingRoom}
              onChange={(e) => setWaitingRoom(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-cyan-400 shrink-0"
            />
          </label>

          {/* Member Invitations */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="inviteSearch" className={`text-xs font-semibold ${labelCls}`}>
                Invite Members ({selectedUserIds.length} selected)
              </label>
              {selectedUserIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedUserIds([])}
                  className={`text-[11px] font-medium hover:underline ${
                    isDark ? 'text-rose-300' : 'text-rose-600'
                  }`}
                >
                  Clear all
                </button>
              )}
            </div>

            {/* Search */}
            <div className="relative mb-2">
              <Search
                className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none ${mutedTextCls}`}
              />
              <input
                id="inviteSearch"
                type="text"
                disabled={submitting}
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search member by name or ID..."
                className={`w-full pl-8 pr-3 py-2 rounded-xl text-xs border focus:outline-none transition-colors ${inputCls}`}
              />
            </div>

            {/* Members List */}
            <div
              className={`max-h-40 overflow-y-auto space-y-1 p-1.5 rounded-xl border ${
                isDark
                  ? 'border-white/15 bg-[#070c22]/70'
                  : 'border-sky-300/65 bg-sky-100/55'
              }`}
            >
              {filteredMembers.length === 0 ? (
                <p className={`text-center py-4 text-xs ${mutedTextCls}`}>No members found</p>
              ) : (
                filteredMembers.map((m) => {
                  const isSelected = selectedUserIds.includes(m.id)
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={submitting}
                      onClick={() => toggleMemberSelection(m.id)}
                      className={`w-full flex items-center justify-between p-2 rounded-lg text-left transition-colors focus-visible:outline-none focus-visible:ring-2 ${
                        isSelected
                          ? isDark
                            ? 'bg-cyan-500/20 border border-cyan-300/45 text-white focus-visible:ring-cyan-300'
                            : 'bg-[linear-gradient(135deg,rgba(186,230,253,0.8)_0%,rgba(249,168,212,0.48)_100%)] border border-cyan-500/70 text-slate-900 focus-visible:ring-cyan-500'
                          : isDark
                          ? 'border border-transparent hover:bg-white/[0.07] text-slate-200 focus-visible:ring-cyan-300'
                          : 'border border-transparent hover:bg-sky-200/55 text-slate-800 focus-visible:ring-cyan-500'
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
                          <p
                            className={`text-[10px] font-mono ${
                              isSelected
                                ? isDark
                                  ? 'text-cyan-200'
                                  : 'text-indigo-800'
                                : mutedTextCls
                            }`}
                          >
                            {m.member_id}
                          </p>
                        </div>
                      </div>
                      <div
                        className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? isDark
                              ? 'bg-cyan-500 border-cyan-300 text-[#041421]'
                              : 'bg-gradient-to-br from-cyan-500 to-indigo-600 border-cyan-600 text-white'
                            : isDark
                            ? 'border-white/30 bg-white/5'
                            : 'border-sky-400/75 bg-sky-100/80'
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
        </form>

        {/* Fixed Reachable Footer Action Buttons */}
        <div
          className={`shrink-0 flex items-center justify-end gap-2.5 px-5 py-4 sm:px-6 border-t ${dividerBorderCls} ${
            isDark
              ? 'bg-white/[0.03]'
              : 'bg-[linear-gradient(90deg,rgba(185,220,255,0.65)_0%,rgba(220,213,255,0.62)_52%,rgba(246,213,237,0.65)_100%)]'
          }`}
        >
          <button
            type="button"
            onClick={closeImmediately}
            disabled={submitting}
            className={`px-4 py-2 rounded-full text-xs sm:text-sm font-medium border transition-colors tc-liquid-btn focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 ${
              isDark
                ? 'bg-white/10 hover:bg-white/20 border-white/25 text-white focus-visible:ring-cyan-300'
                : 'bg-[#D5E9FF] hover:bg-[#F6D5ED] border-[#A9CCFF] hover:border-[#EAB5DC] text-[#172554] focus-visible:ring-[#A9CCFF]'
            }`}
          >
            Cancel
          </button>
          <Button
            type="submit"
            form="create-meeting-form"
            size="sm"
            loading={submitting}
            loadingText="Scheduling..."
            disabled={!title.trim()}
          >
            Schedule Meeting
          </Button>
        </div>
      </div>
    </div>
  )

  return (
    <>
      {typeof document !== 'undefined' ? createPortal(modalPortal, document.body) : modalPortal}

      {/* Unsaved Changes Confirmation Dialog for Escape / Backdrop Click */}
      <Modal
        isOpen={discardConfirmOpen}
        onClose={() => setDiscardConfirmOpen(false)}
        title="Discard Unsaved Meeting?"
        maxWidth="md"
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDiscardConfirmOpen(false)}
            >
              Keep Editing
            </Button>
            <Button
              type="button"
              variant="danger"
              onClick={() => {
                resetForm()
                onClose()
              }}
            >
              Discard Changes
            </Button>
          </div>
        }
      >
        <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-300/35 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-sm text-slate-100">
            You have unsaved meeting details. Are you sure you want to close without scheduling?
          </p>
        </div>
      </Modal>
    </>
  )
}
