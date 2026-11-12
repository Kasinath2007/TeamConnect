import { formatLastActiveMinutes, isUserCurrentlyActive } from '../../utils/validation'

interface PresenceBadgeProps {
  isOnline?: boolean | null
  lastSeenAt?: string | null
  compact?: boolean
}

export default function PresenceBadge({
  isOnline,
  lastSeenAt,
  compact = false,
}: PresenceBadgeProps) {
  const active = isUserCurrentlyActive(isOnline, lastSeenAt)
  const label = compact
    ? active
      ? 'Active'
      : 'Inactive'
    : formatLastActiveMinutes(isOnline, lastSeenAt)

  return (
    <span
      title={formatLastActiveMinutes(isOnline, lastSeenAt)}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        active
          ? 'bg-emerald-400/15 text-emerald-200 border-emerald-300/40'
          : 'bg-slate-400/15 text-slate-200 border-white/20'
      }`}
    >
      <span
        className={`w-2 h-2 rounded-full ${
          active ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'
        }`}
      />
      <span>{label}</span>
    </span>
  )
}
