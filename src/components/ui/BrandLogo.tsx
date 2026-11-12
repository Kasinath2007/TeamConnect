import { useBranding } from '../../hooks/useBranding'

interface BrandLogoProps {
  variant?: 'light' | 'dark'
  sizeOverride?: number
  logoUrlOverride?: string | null
  maxSize?: number
  showTitle?: boolean
  titleClassName?: string
}

export default function BrandLogo({
  variant = 'dark',
  sizeOverride,
  logoUrlOverride,
  maxSize,
  showTitle = true,
  titleClassName,
}: BrandLogoProps) {
  const { branding } = useBranding()
  const activeUrl = logoUrlOverride !== undefined ? logoUrlOverride : branding.logo_url
  const configuredSize = sizeOverride ?? branding.logo_size ?? 40
  const displayHeight = maxSize ? Math.min(configuredSize, maxSize) : configuredSize

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0">
      {activeUrl ? (
        <img
          src={activeUrl}
          alt="Team Connect logo"
          style={{ height: `${displayHeight}px`, maxWidth: `${Math.round(displayHeight * 2.5)}px` }}
          className="object-contain rounded-xl shadow-[0_6px_18px_rgba(3,6,20,0.45)] bg-white/95 p-0.5 border border-white/60"
        />
      ) : (
        <div
          style={{ width: `${displayHeight}px`, height: `${displayHeight}px` }}
          className={`rounded-2xl flex items-center justify-center font-bold transition-all border ${
            variant === 'light'
              ? 'bg-gradient-to-br from-violet-600 to-indigo-700 text-white border-white/50 shadow-[0_6px_18px_rgba(109,74,255,0.45)]'
              : 'bg-gradient-to-br from-violet-400/90 via-indigo-500/85 to-cyan-400/85 text-white border-white/50 shadow-[0_8px_20px_rgba(109,74,255,0.45),inset_0_1px_0_rgba(255,255,255,0.65)]'
          }`}
        >
          <span style={{ fontSize: `${Math.max(11, Math.round(displayHeight * 0.36))}px` }}>
            TC
          </span>
        </div>
      )}
      {showTitle && (
        <span
          className={
            titleClassName ??
            `text-lg font-bold tracking-tight ${
              variant === 'light' ? 'text-navy-900' : 'text-white'
            }`
          }
        >
          Team Connect
        </span>
      )}
    </div>
  )
}
