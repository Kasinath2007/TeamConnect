import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  CheckCheck,
  ChevronRight,
  MessageCircle,
  Settings,
  X,
} from 'lucide-react'
import { useNotifications } from '../../hooks/useNotifications'
import type { InAppNotification } from '../../types/database'

interface NotificationDropdownProps {
  isOpen: boolean
  onClose: () => void
  anchorRef: React.RefObject<HTMLButtonElement | null>
}

export default function NotificationDropdown({
  isOpen,
  onClose,
  anchorRef,
}: NotificationDropdownProps) {
  const {
    notifications,
    unreadPrivateCount,
    totalUnreadCount,
    preferences,
    updatePreferences,
    markRead,
    markAllRead,
  } = useNotifications()
  const navigate = useNavigate()

  const dropdownRef = useRef<HTMLDivElement | null>(null)
  const [showPrefs, setShowPrefs] = useState(false)
  const [coords, setCoords] = useState<{ top: number; right: number; width: number }>({
    top: 72,
    right: 16,
    width: 384,
  })

  // Measure anchor position
  useEffect(() => {
    if (!isOpen) return

    const updatePosition = () => {
      if (!anchorRef.current) return
      const rect = anchorRef.current.getBoundingClientRect()
      const viewportWidth = window.innerWidth
      const dropdownWidth = Math.min(384, viewportWidth - 24)
      const right = Math.max(12, viewportWidth - rect.right)

      setCoords({
        top: rect.bottom + 8,
        right,
        width: dropdownWidth,
      })
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
    }
  }, [anchorRef, isOpen])

  // Close on outside click or Escape
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(target) &&
        anchorRef.current &&
        !anchorRef.current.contains(target)
      ) {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)

    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
    }
  }, [anchorRef, onClose, isOpen])

  if (!isOpen) return null

  return createPortal(
    <div
      ref={dropdownRef}
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        right: `${coords.right}px`,
        width: `${coords.width}px`,
        zIndex: 99999,
      }}
      className="tc-notif-dropdown rounded-3xl p-4 border shadow-2xl backdrop-blur-2xl animate-modal-in transition-all"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-black/10 dark:border-white/15">
        <div>
          <p className="text-sm font-bold text-slate-900 dark:text-white">Notifications</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-300">
            {totalUnreadCount} unread alert{totalUnreadCount === 1 ? '' : 's'}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowPrefs((s) => !s)}
            title="Notification preferences"
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/15 text-slate-600 dark:text-slate-200 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>
          {notifications.some((n) => !n.is_read) && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              className="text-xs text-sky-600 dark:text-cyan-200 hover:underline inline-flex items-center gap-1 px-2 py-1 rounded-full hover:bg-black/5 dark:hover:bg-white/10"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              Read all
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1.5 rounded-full hover:bg-black/5 dark:hover:bg-white/15 text-slate-500 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preferences accordion */}
      {showPrefs && (
        <div className="my-2.5 p-3 rounded-2xl bg-black/5 dark:bg-white/10 border border-black/10 dark:border-white/15 space-y-2 text-xs text-slate-700 dark:text-slate-100">
          <p className="font-semibold text-slate-900 dark:text-white">Popup Preferences</p>
          {(
            [
              ['group_messages', 'Group Chat popups'],
              ['private_messages', 'Private Message popups'],
              ['event_reminders', 'Event Reminder alerts'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 cursor-pointer">
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(preferences[key])}
                onChange={(e) =>
                  void updatePreferences({
                    ...preferences,
                    [key]: e.target.checked,
                  })
                }
                className="accent-sky-600 dark:accent-cyan-400"
              />
            </label>
          ))}
        </div>
      )}

      {/* Unread DM banner */}
      {unreadPrivateCount > 0 && (
        <button
          type="button"
          onClick={() => {
            onClose()
            navigate('/chat?tab=dm')
          }}
          className="w-full mt-2.5 p-2.5 rounded-2xl bg-sky-500/15 border border-sky-400/35 text-left flex items-center justify-between gap-2 hover:bg-sky-500/25 transition-colors"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-sky-800 dark:text-cyan-100">
            <MessageCircle className="w-4 h-4 text-sky-600 dark:text-cyan-300" />
            {unreadPrivateCount} unread private message{unreadPrivateCount === 1 ? '' : 's'}
          </span>
          <span className="text-[11px] font-bold text-sky-700 dark:text-cyan-200 inline-flex items-center gap-0.5">
            Open Chat
            <ChevronRight className="w-3 h-3" />
          </span>
        </button>
      )}

      {/* Notifications scroll list */}
      <div className="mt-2.5 max-h-[min(440px,calc(100vh-140px))] overflow-y-auto space-y-2 pr-1">
        {notifications.length === 0 ? (
          <div className="text-center py-8 text-slate-400 dark:text-slate-400 space-y-1">
            <Bell className="w-6 h-6 mx-auto opacity-50 mb-1" />
            <p className="text-xs font-medium">No notifications yet.</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Event reminders and chat alerts will appear here.
            </p>
          </div>
        ) : (
          notifications.slice(0, 30).map((notif: InAppNotification) => (
            <button
              key={notif.id}
              type="button"
              onClick={() => {
                void markRead(notif.id)
                onClose()
                if (notif.link_path) {
                  navigate(notif.link_path)
                }
              }}
              className={`w-full text-left p-3 rounded-2xl border transition-all ${
                notif.is_read
                  ? 'bg-black/[0.02] dark:bg-white/5 border-black/5 dark:border-white/10 text-slate-600 dark:text-slate-300'
                  : 'bg-sky-500/10 dark:bg-white/15 border-sky-400/40 dark:border-cyan-300/40 text-slate-900 dark:text-white shadow-sm'
              } hover:bg-sky-500/15 dark:hover:bg-white/20`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-bold leading-tight line-clamp-1">{notif.title}</p>
                {!notif.is_read && (
                  <span className="w-2 h-2 rounded-full bg-sky-500 dark:bg-cyan-300 shrink-0 mt-0.5" />
                )}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-200 line-clamp-2 mt-1 leading-relaxed">
                {notif.body}
              </p>
              <p className="text-[10px] text-slate-400 dark:text-slate-400 mt-1.5 tabular-nums">
                {new Date(notif.created_at).toLocaleString([], {
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </p>
            </button>
          ))
        )}
      </div>
    </div>,
    document.body,
  )
}
