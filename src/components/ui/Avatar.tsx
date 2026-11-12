import { useEffect, useState } from 'react'

interface AvatarProps {
  name: string
  src?: string
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
  status?: 'online' | 'offline' | 'away' | 'busy'
  glow?: boolean
}

const sizes = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-16 h-16 text-lg',
}

const statusColors = {
  online: 'bg-emerald-400',
  offline: 'bg-slate-400',
  away: 'bg-amber-400',
  busy: 'bg-rose-500',
}

function getInitials(name: string): string {
  return (
    name
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || 'TC'
  )
}

export default function Avatar({ name, src, size = 'md', status, glow = false }: AvatarProps) {
  const [imgError, setImgError] = useState(false)

  useEffect(() => {
    setImgError(false)
  }, [src])

  const ringClass = glow
    ? 'ring-2 ring-cyan-300/80 shadow-[0_0_24px_rgba(34,211,238,0.45),0_0_10px_rgba(124,77,255,0.45)]'
    : 'ring-2 ring-white/45 shadow-[0_6px_16px_rgba(6,10,24,0.4)]'

  const showImage = Boolean(src) && !imgError

  return (
    <div className="relative inline-flex shrink-0">
      {showImage ? (
        <img
          src={src}
          alt={name}
          loading="lazy"
          decoding="async"
          onError={() => setImgError(true)}
          className={`${sizes[size]} rounded-full object-cover ${ringClass}`}
        />
      ) : (
        <div
          className={`${sizes[size]} rounded-full bg-gradient-to-br from-violet-500/80 via-indigo-500/75 to-cyan-500/80 ${ringClass} flex items-center justify-center font-semibold text-white select-none`}
        >
          {getInitials(name)}
        </div>
      )}
      {status && (
        <span
          className={`absolute bottom-0 right-0 w-3 h-3 ${statusColors[status]} rounded-full border-2 border-[#0d1433]`}
        />
      )}
    </div>
  )
}

export function AvatarStack({
  members,
  max = 5,
}: {
  members: Array<{ id: string; name: string; src?: string | null }>
  max?: number
}) {
  if (members.length === 0) return null
  const shown = members.slice(0, max)
  return (
    <div className="flex items-center -space-x-2">
      {shown.map((m) => (
        <div key={m.id} title={m.name} className="inline-flex">
          <Avatar name={m.name} src={m.src ?? undefined} size="xs" />
        </div>
      ))}
    </div>
  )
}
