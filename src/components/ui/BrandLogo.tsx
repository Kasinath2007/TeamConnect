import { useState } from 'react'
import { useBranding } from '../../hooks/useBranding'

interface BrandLogoProps {
  variant?: 'light' | 'dark'
  sizeOverride?: number
  logoUrlOverride?: string | null
  maxSize?: number
  showTitle?: boolean
  titleClassName?: string
  layout?: 'horizontal' | 'stacked'
  logoClassName?: string
}

export default function BrandLogo({
  variant = 'dark',
  sizeOverride,
  logoUrlOverride,
  maxSize,
  showTitle = true,
  titleClassName,
  layout = 'horizontal',
  logoClassName,
}: BrandLogoProps) {
  const { branding } = useBranding()
  const [imgError, setImgError] = useState(false)
  const activeUrl = logoUrlOverride || branding.logo_url || '/images/team-connect-logo.jpg'
  const configuredSize = sizeOverride ?? branding.logo_size ?? 40
  const displayHeight = maxSize ? Math.min(configuredSize, maxSize) : configuredSize

  const inlineSizeStyle = logoClassName
    ? undefined
    : { height: `${displayHeight}px`, width: `${displayHeight}px` }

  return (
    <div
      className={`inline-flex items-center shrink-0 ${
        layout === 'stacked' ? 'flex-col gap-2.5 text-center' : 'gap-2.5'
      }`}
    >
      {activeUrl && !imgError ? (
        <img
          src={activeUrl}
          alt="Team Connect logo"
          onError={() => setImgError(true)}
          style={inlineSizeStyle}
          className={`${logoClassName ?? ''} object-contain rounded-full shadow-[0_6px_18px_rgba(0,0,0,0.3)] bg-white p-0.5 border border-white/60`}
        />
      ) : (
        <div
          style={inlineSizeStyle}
          className={`${logoClassName ?? ''} rounded-2xl flex items-center justify-center font-bold transition-all border ${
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
