import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  ExternalLink,
  MapPin,
  MessageSquareShare,
  Play,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Modal,
  PageLoadingSkeleton,
  ToastBanner,
} from '../components/ui'
import { SplitReveal } from '../components/animations'
import { useAuth } from '../hooks/useAuth'
import {
  adminDispatchEventReminder,
  createEventWithReminders,
  deleteEvent,
  fetchEventsWithReminders,
  markWhatsAppReminderPreparedSent,
  triggerEventAutomation,
  updateEventWithReminders,
} from '../services/teamconnect'
import type { EventReminder, EventWithReminders } from '../types/database'
import {
  buildWhatsAppReminderMessage,
  validateEventSchedule,
  WHATSAPP_GROUP_INVITE_URL,
} from '../utils/validation'

const REMINDER_LABELS: Record<EventReminder['reminder_type'], string> = {
  '7_days_before': '7 Days Before',
  '2_days_before': '2 Days Before',
  night_before: 'Night Before (8:00 PM)',
  manual_whatsapp: 'WhatsApp Group',
}

const REMINDER_STATUS_VARIANT: Record<
  EventReminder['status'],
  'info' | 'success' | 'warning' | 'danger' | 'default'
> = {
  scheduled: 'info',
  sent: 'success',
  failed: 'danger',
  cancelled: 'default',
}

export default function Events() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'

  const [events, setEvents] = useState<EventWithReminders[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'upcoming' | 'completed' | 'history'>('upcoming')
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [runningAutomation, setRunningAutomation] = useState(false)
  const [dispatchingReminderId, setDispatchingReminderId] = useState<string | null>(null)

  // Modal state (Admin create/edit)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<EventWithReminders | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [eventDate, setEventDate] = useState('')
  const [startTime, setStartTime] = useState('10:00')
  const [endTime, setEndTime] = useState('11:00')
  const [location, setLocation] = useState('')
  const [instructions, setInstructions] = useState('')
  const [isPublished, setIsPublished] = useState(true)
  const [retentionDays, setRetentionDays] = useState(90)
  const [saving, setSaving] = useState(false)

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<EventWithReminders | null>(null)
  const [deleting, setDeleting] = useState(false)

  // WhatsApp prepared message modal
  const [whatsappEvent, setWhatsappEvent] = useState<EventWithReminders | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  const loadEvents = useCallback(async () => {
    try {
      setError(null)
      const list = await fetchEventsWithReminders()
      setEvents(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load events.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadEvents()
  }, [loadEvents])

  const nowMs = Date.now()
  const categorized = useMemo(() => {
    const upcoming: EventWithReminders[] = []
    const completed: EventWithReminders[] = []

    for (const ev of events) {
      const endsMs = new Date(ev.ends_at).getTime()
      const isFinished =
        ev.status === 'completed' ||
        ev.status === 'archived' ||
        (!Number.isNaN(endsMs) && endsMs <= nowMs)

      if (isFinished) {
        completed.push(ev)
      } else {
        upcoming.push(ev)
      }
    }

    return {
      upcoming,
      completed: completed.reverse(),
    }
  }, [events, nowMs])

  const allRemindersList = useMemo(() => {
    const list: Array<{ event: EventWithReminders; reminder: EventReminder }> = []
    for (const ev of events) {
      for (const rem of ev.reminders) {
        list.push({ event: ev, reminder: rem })
      }
    }
    return list.sort(
      (a, b) =>
        new Date(b.reminder.scheduled_for).getTime() -
        new Date(a.reminder.scheduled_for).getTime(),
    )
  }, [events])

  const displayedEvents = tab === 'upcoming' ? categorized.upcoming : categorized.completed

  function openCreateModal() {
    setEditingEvent(null)
    setTitle('')
    setDescription('')
    setEventDate('')
    setStartTime('10:00')
    setEndTime('11:00')
    setLocation('')
    setInstructions('')
    setIsPublished(true)
    setRetentionDays(90)
    setError(null)
    setModalOpen(true)
  }

  function openEditModal(ev: EventWithReminders) {
    setEditingEvent(ev)
    setTitle(ev.title)
    setDescription(ev.description)
    setEventDate(ev.event_date)
    setStartTime(String(ev.start_time).slice(0, 5))
    setEndTime(String(ev.end_time).slice(0, 5))
    setLocation(ev.location)
    setInstructions(ev.instructions)
    setIsPublished(ev.is_published)
    setRetentionDays(ev.retention_days ?? 90)
    setError(null)
    setModalOpen(true)
  }

  async function handleSaveEvent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.id) return
    setError(null)
    setSuccess(null)

    if (title.trim().length < 2) {
      setError('Event title must be at least 2 characters.')
      return
    }

    const scheduleCheck = validateEventSchedule(eventDate, startTime, endTime)
    if (!scheduleCheck.valid || !scheduleCheck.startsAt || !scheduleCheck.endsAt) {
      setError(scheduleCheck.error ?? 'Invalid event schedule.')
      return
    }

    try {
      setSaving(true)
      const payload = {
        title: title.trim(),
        description: description.trim(),
        event_date: eventDate,
        start_time: `${startTime}:00`.slice(0, 8),
        end_time: `${endTime}:00`.slice(0, 8),
        starts_at: scheduleCheck.startsAt.toISOString(),
        ends_at: scheduleCheck.endsAt.toISOString(),
        location: location.trim(),
        instructions: instructions.trim(),
        is_published: isPublished,
        retention_days: Math.max(1, retentionDays || 90),
      }

      if (editingEvent) {
        await updateEventWithReminders(editingEvent.id, payload)
        setSuccess(`Updated event "${payload.title}" and refreshed automated reminders.`)
      } else {
        await createEventWithReminders(user.id, payload)
        setSuccess(`Created event "${payload.title}" with automated 7d / 2d / night-before reminders.`)
      }
      setModalOpen(false)
      await loadEvents()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save event.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return
    try {
      setDeleting(true)
      await deleteEvent(deleteTarget.id)
      setSuccess(`Deleted event "${deleteTarget.title}".`)
      setDeleteTarget(null)
      await loadEvents()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete event.')
    } finally {
      setDeleting(false)
    }
  }

  async function handleRunAutomation() {
    try {
      setRunningAutomation(true)
      setError(null)
      const res = await triggerEventAutomation()
      setSuccess(
        `Automation run complete: ${res.completedUpdated} completed, ${res.remindersSent} reminders sent (${res.notificationsInserted} notifications).`,
      )
      await loadEvents()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to run event automation.')
    } finally {
      setRunningAutomation(false)
    }
  }

  async function handleDispatchReminder(reminderId: string, force = true) {
    try {
      setDispatchingReminderId(reminderId)
      setError(null)
      const res = await adminDispatchEventReminder(reminderId, force)
      setSuccess(
        `Dispatched in-app reminder to ${res.notifications_dispatched} approved member(s). Check notification bell!`,
      )
      await loadEvents()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to dispatch reminder.')
    } finally {
      setDispatchingReminderId(null)
    }
  }

  async function handleCopyMessage(ev: EventWithReminders) {
    const msg = buildWhatsAppReminderMessage(ev)
    try {
      await navigator.clipboard.writeText(msg)
      setCopiedId(ev.id)
      setSuccess('Prepared WhatsApp reminder message copied to clipboard.')
      window.setTimeout(() => setCopiedId(null), 2500)
    } catch {
      setError('Unable to copy automatically. Please copy from the text box.')
    }
  }

  async function handleMarkWhatsAppSent(ev: EventWithReminders) {
    const msg = buildWhatsAppReminderMessage(ev)
    try {
      await markWhatsAppReminderPreparedSent(ev.id, msg)
      setSuccess(`Recorded WhatsApp group reminder delivery for "${ev.title}".`)
      setWhatsappEvent(null)
      await loadEvents()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update WhatsApp reminder status.')
    }
  }

  if (loading) {
    return <PageLoadingSkeleton cards={4} />
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <SplitReveal as="h1" className="section-title" text="Events & Reminders" />
            <Badge variant="info">
              <span className="inline-flex items-center gap-1">
                <CalendarDays className="w-3.5 h-3.5" />
                {categorized.upcoming.length} Upcoming
              </span>
            </Badge>
          </div>
          <p className="section-subtitle mt-1">
            Team events with automated 7-day, 2-day, and night-before reminders plus WhatsApp group preparation.
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center gap-2.5 flex-wrap">
            <Button
              variant="secondary"
              size="sm"
              disabled={runningAutomation}
              onClick={() => void handleRunAutomation()}
            >
              <Play className="w-4 h-4 mr-1.5" />
              {runningAutomation ? 'Running...' : 'Run Automation'}
            </Button>
            <Button size="sm" onClick={openCreateModal}>
              <Plus className="w-4 h-4 mr-1.5" />
              Create Event
            </Button>
          </div>
        )}
      </div>

      {error && <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />}
      {success && (
        <ToastBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setTab('upcoming')}
          className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
            tab === 'upcoming'
              ? 'glass-active-lens text-white border-white/40'
              : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/15'
          }`}
        >
          Upcoming &amp; Ongoing ({categorized.upcoming.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('completed')}
          className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
            tab === 'completed'
              ? 'glass-active-lens text-white border-white/40'
              : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/15'
          }`}
        >
          Completed History ({categorized.completed.length})
        </button>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`px-4 py-2 rounded-full text-sm font-medium border transition-colors ${
              tab === 'history'
                ? 'glass-active-lens text-white border-white/40'
                : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/15'
            }`}
          >
            Reminder History ({allRemindersList.length})
          </button>
        )}
      </div>

      {/* Events List or Reminder History Table */}
      {tab === 'history' ? (
        <Card className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-white/15">
            <div>
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                Automated Reminder Delivery History
              </h2>
              <p className="text-xs text-slate-300 mt-0.5">
                Full delivery audit across all scheduled 7-day, 2-day, night-before, and WhatsApp reminders.
              </p>
            </div>
            <div className="text-xs text-slate-300">
              Total schedules: <strong className="text-white">{allRemindersList.length}</strong>
            </div>
          </div>

          {allRemindersList.length === 0 ? (
            <EmptyState
              icon={<Bell className="w-6 h-6" />}
              title="No reminders recorded"
              description="Scheduled reminders will appear here when events are created or published."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-white/15 text-slate-300">
                    <th className="py-2.5 px-3">Event Title</th>
                    <th className="py-2.5 px-3">Reminder Tier</th>
                    <th className="py-2.5 px-3">Scheduled For</th>
                    <th className="py-2.5 px-3">Channel</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Sent / Log Time</th>
                    <th className="py-2.5 px-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-slate-200">
                  {allRemindersList.map(({ event: ev, reminder: rem }) => (
                    <tr key={rem.id} className="hover:bg-white/5 transition-colors">
                      <td className="py-2.5 px-3 font-semibold text-white">
                        {ev.title}
                        <span className="block text-[11px] text-slate-400 font-normal">
                          {ev.event_date}
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant="default">{REMINDER_LABELS[rem.reminder_type]}</Badge>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        {new Date(rem.scheduled_for).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2.5 px-3 capitalize">
                        {rem.delivery_channel === 'in_app' ? 'In-App Bell' : 'WhatsApp Group'}
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge variant={REMINDER_STATUS_VARIANT[rem.status]}>
                          {rem.status}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 tabular-nums text-slate-400">
                        {rem.sent_at
                          ? new Date(rem.sent_at).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : 'Pending'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={dispatchingReminderId === rem.id}
                          onClick={() => void handleDispatchReminder(rem.id, true)}
                        >
                          {dispatchingReminderId === rem.id ? 'Sending...' : 'Test Send'}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : displayedEvents.length === 0 ? (
        <Card>
          <EmptyState
            icon={<CalendarDays className="w-7 h-7" />}
            title={tab === 'upcoming' ? 'No upcoming events scheduled' : 'No completed events yet'}
            description={
              tab === 'upcoming'
                ? 'Upcoming team events will appear here with automated reminders.'
                : 'Completed events are automatically archived here after their end time.'
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {displayedEvents.map((ev) => {
            const startsMs = new Date(ev.starts_at).getTime()
            const endsMs = new Date(ev.ends_at).getTime()
            const computedStatus =
              ev.status === 'completed' || ev.status === 'archived' || endsMs <= nowMs
                ? 'completed'
                : startsMs <= nowMs
                  ? 'ongoing'
                  : 'upcoming'

            return (
              <Card key={ev.id} className="flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h2 className="text-lg font-bold text-white truncate">{ev.title}</h2>
                        <Badge
                          variant={
                            computedStatus === 'completed'
                              ? 'success'
                              : computedStatus === 'ongoing'
                                ? 'warning'
                                : 'info'
                          }
                        >
                          {computedStatus === 'ongoing'
                            ? 'Ongoing'
                            : computedStatus === 'completed'
                              ? 'Completed'
                              : 'Upcoming'}
                        </Badge>
                        {!ev.is_published && <Badge variant="default">Draft</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200 mt-1.5">
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="w-3.5 h-3.5 text-cyan-300" />
                          {ev.event_date}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-cyan-300" />
                          {String(ev.start_time).slice(0, 5)} – {String(ev.end_time).slice(0, 5)}
                        </span>
                        {ev.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-cyan-300" />
                            {ev.location}
                          </span>
                        )}
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditModal(ev)}
                          aria-label={`Edit ${ev.title}`}
                          className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-slate-100 border border-white/15"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(ev)}
                          aria-label={`Delete ${ev.title}`}
                          className="p-2 rounded-full bg-rose-500/15 hover:bg-rose-500/30 text-rose-200 border border-rose-300/30"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  {ev.description && (
                    <p className="text-sm text-[#d5e0fb] leading-relaxed whitespace-pre-line">
                      {ev.description}
                    </p>
                  )}

                  {ev.instructions && (
                    <div className="p-3 rounded-2xl bg-white/10 border border-white/15 text-xs text-slate-100">
                      <span className="font-semibold text-cyan-200">Instructions: </span>
                      {ev.instructions}
                    </div>
                  )}

                  {/* Reminders & Delivery Status */}
                  <div className="pt-2 border-t border-white/15 space-y-2">
                    <p className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-cyan-300" />
                      Automated Reminders &amp; Delivery Status
                    </p>
                    {ev.reminders.length === 0 ? (
                      <p className="text-xs text-slate-300">
                        No future reminders scheduled for this event.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {ev.reminders.map((rem) => (
                          <div
                            key={rem.id}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] text-slate-100"
                          >
                            <span>{REMINDER_LABELS[rem.reminder_type]}</span>
                            <Badge variant={REMINDER_STATUS_VARIANT[rem.status]}>
                              {rem.status}
                            </Badge>
                            {isAdmin && (
                              <button
                                type="button"
                                disabled={dispatchingReminderId === rem.id}
                                onClick={() => void handleDispatchReminder(rem.id, true)}
                                className="ml-1 text-[10px] text-cyan-200 hover:text-white underline font-semibold cursor-pointer disabled:opacity-50"
                                title="Dispatch this reminder in-app immediately to all members"
                              >
                                {dispatchingReminderId === rem.id ? 'Sending...' : 'Test Send'}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Admin WhatsApp Group Reminder Bar */}
                {isAdmin && computedStatus !== 'completed' && (
                  <div className="pt-3 border-t border-white/15 flex flex-wrap items-center justify-between gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setWhatsappEvent(ev)}
                    >
                      <MessageSquareShare className="w-3.5 h-3.5 mr-1.5" />
                      WhatsApp Group Reminder
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => void handleCopyMessage(ev)}
                    >
                      <Copy className="w-3.5 h-3.5 mr-1.5" />
                      {copiedId === ev.id ? 'Copied!' : 'Copy Message'}
                    </Button>
                  </div>
                )}
              </Card>
            )
          })}
        </div>
      )}

      {/* Create / Edit Event Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingEvent ? 'Edit Event' : 'Create Event'}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="event-form" disabled={saving}>
              {saving ? 'Saving...' : editingEvent ? 'Save Changes' : 'Create Event'}
            </Button>
          </div>
        }
      >
        <form id="event-form" onSubmit={handleSaveEvent} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Event Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Monthly Sprint Review"
              className="input-field"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Date *</label>
              <input
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Start Time *</label>
              <input
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">End Time *</label>
              <input
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Location</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Main Conference Hall / Google Meet"
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Agenda and key details..."
              className="input-field resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">
              Relevant Instructions
            </label>
            <textarea
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              placeholder="Any preparation or attendance instructions..."
              className="input-field resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 text-sm text-slate-100 cursor-pointer">
              <input
                type="checkbox"
                checked={isPublished}
                onChange={(e) => setIsPublished(e.target.checked)}
                className="accent-cyan-400"
              />
              Publish to all Members
            </label>
            <div>
              <label className="block text-xs font-medium text-slate-200 mb-1">
                History Retention (days)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value) || 90)}
                className="input-field"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* WhatsApp Group Reminder Modal */}
      <Modal
        isOpen={Boolean(whatsappEvent)}
        onClose={() => setWhatsappEvent(null)}
        title="Send Reminder to WhatsApp Group"
        footer={
          whatsappEvent ? (
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => void handleCopyMessage(whatsappEvent)}>
                <Copy className="w-4 h-4 mr-1.5" />
                Copy Message
              </Button>
              <a
                href={WHATSAPP_GROUP_INVITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center px-4 py-2 rounded-full text-sm font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition-colors"
              >
                <ExternalLink className="w-4 h-4 mr-1.5" />
                Open WhatsApp Group
              </a>
              <Button onClick={() => void handleMarkWhatsAppSent(whatsappEvent)}>
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                Mark as Sent
              </Button>
            </div>
          ) : null
        }
      >
        {whatsappEvent && (
          <div className="space-y-4">
            <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-300/30 text-xs text-amber-100 leading-relaxed">
              Note: WhatsApp Business Cloud API does not support automated sending to group
              invitation links. Copy the prepared reminder below, open the Team Connect WhatsApp
              group, paste and send, then click <strong>Mark as Sent</strong> to log delivery.
            </div>
            <textarea
              readOnly
              rows={10}
              value={buildWhatsAppReminderMessage(whatsappEvent)}
              className="input-field font-mono text-xs resize-none"
            />
          </div>
        )}
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
        title="Delete Event"
        recordLabel={deleteTarget?.title ?? ''}
        description="This deletes the event and its scheduled reminders permanently."
        loading={deleting}
      />
    </div>
  )
}
