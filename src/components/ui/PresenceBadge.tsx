import { useEffect, useState } from 'react'
import { formatLastActiveMinutes, isUserCurrentlyActive } from '../../utils/validation'
import { usePresence } from '../../hooks/usePresence'

interface PresenceBadgeProps {
  userId?: string | null
  isOnline?: boolean | null
  lastSeenAt?: string | null
  compact?: boolean
}

export default function PresenceBadge({
  userId,
  isOnline,
  lastSeenAt,
  compact = false,
}: PresenceBadgeProps) {
  const [, setTick] = useState(0)
  const { getUserPresence } = usePresence()

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTick((t) => t + 1)
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [])

  const current = getUserPresence(userId, isOnline, lastSeenAt)
  const active = isUserCurrentlyActive(current.is_online, current.last_seen_at)
  const label = compact
    ? active
      ? 'Active'
      : 'Inactive'
    : formatLastActiveMinutes(current.is_online, current.last_seen_at)

  return (
    <span
      title={formatLastActiveMinutes(current.is_online, current.last_seen_at)}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border transition-colors ${
        active
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40'
          : 'bg-slate-500/15 text-slate-300 border-white/20'
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full shrink-0 ${
          active ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'
        }`}
      />
      <span className="whitespace-nowrap">{label}</span>
    </span>
  )
}
