export const GITHUB_URL_REGEX =
  /^https?:\/\/(www\.)?github\.com\/[A-Za-z0-9_.-]+\/?([?#].*)?$/i

export const LINKEDIN_URL_REGEX =
  /^https?:\/\/([a-z]{2,3}\.)?linkedin\.com\/(in|pub|company)\/[A-Za-z0-9_%.-]+\/?([?#].*)?$/i

export const WHATSAPP_GROUP_INVITE_URL =
  'https://chat.whatsapp.com/DyvtEdTZ6Pr8aP5HM6irWI'

export function isValidGitHubUrl(url: string): boolean {
  return GITHUB_URL_REGEX.test(url.trim())
}

export function isValidLinkedInUrl(url: string): boolean {
  return LINKEDIN_URL_REGEX.test(url.trim())
}

export function validateEventSchedule(
  eventDate: string,
  startTime: string,
  endTime: string,
): { valid: boolean; error?: string; startsAt?: Date; endsAt?: Date } {
  if (!eventDate || !startTime || !endTime) {
    return { valid: false, error: 'Event date, start time, and end time are required.' }
  }

  const startsAt = new Date(`${eventDate}T${startTime}`)
  const endsAt = new Date(`${eventDate}T${endTime}`)

  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime())) {
    return { valid: false, error: 'Please provide a valid event date and time.' }
  }

  if (endsAt.getTime() <= startsAt.getTime()) {
    return { valid: false, error: 'End time must be after start time.' }
  }

  return { valid: true, startsAt, endsAt }
}

export function buildWhatsAppReminderMessage(event: {
  title: string
  event_date: string
  start_time: string
  end_time: string
  location: string
  description: string
  instructions?: string
}): string {
  const lines = [
    `*Team Connect Event Reminder*`,
    ``,
    `*Event:* ${event.title}`,
    `*Date:* ${event.event_date}`,
    `*Time:* ${String(event.start_time).slice(0, 5)} – ${String(event.end_time).slice(0, 5)}`,
    `*Location:* ${event.location || 'TBA'}`,
  ]
  if (event.description?.trim()) {
    lines.push(``, `*Details:*`, event.description.trim())
  }
  if (event.instructions?.trim()) {
    lines.push(``, `*Instructions:*`, event.instructions.trim())
  }
  lines.push(``, `Please be on time and check Team Connect Events for updates.`)
  return lines.join('\n')
}

export const PRESENCE_ACTIVE_THRESHOLD_MINUTES = 5

export function isUserCurrentlyActive(
  isOnline?: boolean | null,
  lastSeenAt?: string | null,
  nowMs = Date.now(),
): boolean {
  if (!lastSeenAt) return false
  const seenMs = new Date(lastSeenAt).getTime()
  if (Number.isNaN(seenMs)) return false
  const diffMs = nowMs - seenMs
  if (diffMs > PRESENCE_ACTIVE_THRESHOLD_MINUTES * 60 * 1000) {
    return false
  }
  if (isOnline === false && diffMs > 20 * 1000) {
    return false
  }
  return true
}

export function formatLastActiveMinutes(
  isOnline?: boolean | null,
  lastSeenAt?: string | null,
  nowMs = Date.now(),
): string {
  if (isUserCurrentlyActive(isOnline, lastSeenAt, nowMs)) {
    return 'Active now'
  }
  if (!lastSeenAt) {
    return 'Inactive • Never seen'
  }
  const seenMs = new Date(lastSeenAt).getTime()
  if (Number.isNaN(seenMs)) return 'Inactive'
  const diffMins = Math.max(1, Math.floor((nowMs - seenMs) / 60000))
  if (diffMins < 60) {
    return `Inactive • ${diffMins}m ago`
  }
  const diffHours = Math.floor(diffMins / 60)
  if (diffHours < 24) {
    return `Inactive • ${diffHours}h ago`
  }
  const diffDays = Math.floor(diffHours / 24)
  return `Inactive • ${diffDays}d ago`
}
