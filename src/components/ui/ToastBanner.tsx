import { useState } from 'react'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'

export interface ToastBannerProps {
  variant: 'error' | 'success' | 'info' | 'warning'
  message: string
  onDismiss?: () => void
  className?: string
}

const styles: Record<ToastBannerProps['variant'], string> = {
  error:
    'bg-rose-500/20 border-rose-300/45 text-rose-100 shadow-[0_12px_28px_-10px_rgba(225,29,72,0.45)]',
  success:
    'bg-emerald-500/20 border-emerald-300/45 text-emerald-100 shadow-[0_12px_28px_-10px_rgba(16,185,129,0.45)]',
  info:
    'bg-cyan-500/20 border-cyan-300/45 text-cyan-50 shadow-[0_12px_28px_-10px_rgba(6,182,212,0.45)]',
  warning:
    'bg-amber-500/20 border-amber-300/45 text-amber-100 shadow-[0_12px_28px_-10px_rgba(245,158,11,0.45)]',
}

const icons: Record<ToastBannerProps['variant'], React.ReactNode> = {
  error: <AlertCircle className="w-4 h-4 text-rose-200 shrink-0 mt-0.5" />,
  success: <CheckCircle2 className="w-4 h-4 text-emerald-200 shrink-0 mt-0.5" />,
  info: <Info className="w-4 h-4 text-cyan-200 shrink-0 mt-0.5" />,
  warning: <AlertTriangle className="w-4 h-4 text-amber-200 shrink-0 mt-0.5" />,
}

/**
 * 4. MICRO-INTERACTION: Toast Drop
 * Applied to inline success, error, warning and information banners.
 * Smooth tactile elastic drop entrance and fluid exit.
 */
export default function ToastBanner({
  variant,
  message,
  onDismiss,
  className = '',
}: ToastBannerProps) {
  const [isDismissing, setIsDismissing] = useState(false)

  const handleDismiss = () => {
    if (!onDismiss) return
    setIsDismissing(true)
    setTimeout(() => {
      onDismiss()
    }, 240)
  }

  return (
    <div
      role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
      className={`backdrop-blur-xl rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-sm transition-all ${
        styles[variant]
      } ${
        isDismissing ? 'animate-toast-drop-out pointer-events-none' : 'animate-toast-drop-in'
      } ${className}`}
    >
      <div className="flex items-start gap-2.5">
        {icons[variant]}
        <span className="leading-snug">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={handleDismiss}
          className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-full opacity-80 hover:opacity-100 hover:bg-white/15 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 cursor-pointer"
          aria-label="Dismiss notification"
        >
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}
