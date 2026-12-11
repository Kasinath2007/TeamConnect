import { useEffect, useRef, useState } from 'react'
import { HelpCircle, LifeBuoy, MessageSquare, Video, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import CopyButton from '../ui/CopyButton'

/**
 * Floating support & quick-help button for authenticated workspace pages.
 */
export default function SupportFloatingButton() {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    function onPointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('mousedown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('mousedown', onPointerDown)
    }
  }, [open])

  const workspaceUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/login` : 'https://team-connect-swart.vercel.app/login'

  return (
    <div
      ref={containerRef}
      className="tc-print-hide fixed bottom-20 md:bottom-6 right-3 md:right-5 z-30 flex flex-col items-end gap-2.5"
    >
      {open && (
        <div
          role="dialog"
          aria-label="TeamConnect support and quick help"
          className="w-72 glass-surface rounded-2xl p-4 border border-white/25 shadow-2xl space-y-3 animate-modal-in"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <LifeBuoy className="w-4 h-4 text-cyan-300" />
              <span>Workspace Support</span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close support menu"
              className="p-1 rounded-full text-slate-300 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <p className="text-xs text-slate-200 leading-relaxed">
            Need help with Member IDs, teams, or live meetings? Browse our FAQ or reach your team
            in Group Chat.
          </p>

          <div className="space-y-1.5">
            <Link
              to="/about#faq"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/10 text-xs font-medium text-white transition-colors"
            >
              <HelpCircle className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>View Frequently Asked Questions</span>
            </Link>
            <Link
              to="/chat"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/10 text-xs font-medium text-white transition-colors"
            >
              <MessageSquare className="w-4 h-4 text-violet-300 shrink-0" />
              <span>Ask in Group Chat</span>
            </Link>
            <Link
              to="/meetings"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.15] border border-white/10 text-xs font-medium text-white transition-colors"
            >
              <Video className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>Join or Schedule a Meeting</span>
            </Link>
          </div>

          <div className="pt-2 border-t border-white/15 flex items-center justify-between gap-2 text-xs text-slate-200">
            <span className="truncate">Share Portal Link</span>
            <CopyButton value={workspaceUrl} label="Copy portal URL" />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Open workspace support"
        title="Help & Support"
        className="min-h-[42px] min-w-[42px] px-3 rounded-full bg-gradient-to-br from-cyan-500/85 to-indigo-600/90 hover:brightness-110 border border-white/35 text-white shadow-lg flex items-center justify-center gap-1.5 tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
      >
        <LifeBuoy className="w-4 h-4 tc-icon-interactive" />
        <span className="hidden sm:inline text-xs font-semibold">Help</span>
      </button>
    </div>
  )
}
