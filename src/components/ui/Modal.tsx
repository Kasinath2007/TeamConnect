import { useEffect, useId, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title: string
  subtitle?: string
  children: ReactNode
  footer?: ReactNode
  maxWidth?: 'md' | 'lg' | 'xl'
  isSubmitting?: boolean
  className?: string
}

const widthClasses = {
  md: 'max-w-[448px]',
  lg: 'max-w-[560px]',
  xl: 'max-w-[760px]',
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

let openModalCount = 0
let previousHtmlOverflow = ''
let previousBodyOverflow = ''

function acquireScrollLock() {
  if (typeof document === 'undefined') return
  if (openModalCount === 0) {
    previousHtmlOverflow = document.documentElement.style.overflow
    previousBodyOverflow = document.body.style.overflow
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
  }
  openModalCount += 1
}

function releaseScrollLock() {
  if (typeof document === 'undefined') return
  openModalCount = Math.max(0, openModalCount - 1)
  if (openModalCount === 0) {
    document.documentElement.style.overflow = previousHtmlOverflow
    document.body.style.overflow = previousBodyOverflow
  }
}

export default function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'lg',
  isSubmitting = false,
  className = '',
}: ModalProps) {
  const titleId = useId()
  const dialogRef = useRef<HTMLDivElement | null>(null)
  const previousFocusRef = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)
  const isSubmittingRef = useRef(isSubmitting)
  const mouseDownOnBackdropRef = useRef(false)
  onCloseRef.current = onClose
  isSubmittingRef.current = isSubmitting

  useEffect(() => {
    if (!isOpen) return

    acquireScrollLock()
    previousFocusRef.current = document.activeElement as HTMLElement | null
    const dialogEl = dialogRef.current
    if (dialogEl) {
      const focusables = dialogEl.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        dialogEl.focus()
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        if (!isSubmittingRef.current) {
          onCloseRef.current()
        }
        return
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
        )
        if (focusables.length === 0) {
          event.preventDefault()
          return
        }
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault()
          first.focus()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      releaseScrollLock()
      previousFocusRef.current?.focus?.()
    }
  }, [isOpen])

  if (!isOpen) return null

  const modalContent = (
    <div
      className="tc-modal-overlay bg-[#030614]/82 backdrop-blur-xl"
      onMouseDown={(e) => {
        mouseDownOnBackdropRef.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (
          !isSubmittingRef.current &&
          mouseDownOnBackdropRef.current &&
          e.target === e.currentTarget
        ) {
          onCloseRef.current()
        }
        mouseDownOnBackdropRef.current = false
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`animate-modal-in tc-modal-container ${widthClasses[maxWidth]} glass-modal-surface rounded-3xl text-white focus:outline-none ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* A. Fixed Header */}
        <div className="shrink-0 flex items-start justify-between gap-4 px-5 py-4 sm:px-6 border-b border-white/15 bg-white/[0.05]">
          <div className="min-w-0">
            <h2 id={titleId} className="text-lg font-semibold text-white">
              {title}
            </h2>
            {subtitle && <p className="text-sm text-slate-200 mt-1">{subtitle}</p>}
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => {
              if (!isSubmittingRef.current) {
                onCloseRef.current()
              }
            }}
            className="min-h-[44px] min-w-[44px] shrink-0 -mr-2 -mt-1 flex items-center justify-center rounded-full text-slate-200 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 disabled:opacity-45 disabled:cursor-not-allowed"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* B. Scrollable Body */}
        <div className="tc-modal-body px-5 py-4 sm:px-6 sm:py-5">{children}</div>

        {/* C. Sticky Footer */}
        {footer && (
          <div className="shrink-0 px-5 py-3.5 sm:px-6 sm:py-4 border-t border-white/15 bg-white/[0.04]">
            {footer}
          </div>
        )}
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent
}
