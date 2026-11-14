import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import {
  Bell,
  Calendar,
  Check,
  CheckCheck,
  ChevronRight,
  MessageCircle,
  MessagesSquare,
  MessageSquare,
  Settings,
  Trash2,
  UsersRound,
  Video,
  X,
} from 'lucide-react'
import { useNotifications } from '../../hooks/useNotifications'
import { useTheme } from '../../hooks/useTheme'
import { supabase } from '../../lib/supabase'
import { Avatar } from '../ui'
import type { InAppNotification, InAppNotificationKind } from '../../types/database'

interface NotificationDropdownProps {
  isOpen: boolean
  onClose: () => void
  anchorRef: React.RefObject<HTMLButtonElement | null>
}

type FilterCategory =
  | 'all'
  | 'unread'
  | 'meeting'
  | 'event'
  | 'group_chat'
  | 'private_chat'
  | 'team_update'

function getNotificationCategory(
  kind: InAppNotificationKind,
): 'meeting' | 'event' | 'group_chat' | 'private_chat' | 'team_update' | 'system' {
  if (kind === 'meeting') return 'meeting'
  if (kind === 'event' || kind === 'event_reminder') return 'event'
  if (kind === 'group_chat' || kind === 'group_message') return 'group_chat'
  if (kind === 'private_chat' || kind === 'private_message') return 'private_chat'
  if (kind === 'team_update') return 'team_update'
  return 'system'
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString)
    const now = new Date()
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000)
    if (diffSec < 45) return 'Just now'
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    if (diffSec < 172800) return 'Yesterday'
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  } catch {
    return 'Recent'
  }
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
    deleteNotification,
  } = useNotifications()
  const { theme } = useTheme()
  const navigate = useNavigate()

  const dropdownRef = useRef<HTMLDivElement | null>(null)
  const [activeCategory, setActiveCategory] = useState<FilterCategory>('all')
  const [showPrefs, setShowPrefs] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actorMap, setActorMap] = useState<
    Record<string, { name: string; avatarUrl: string | null }>
  >({})

  const [coords, setCoords] = useState<{ top: number; right: number; width: number }>({
    top: 72,
    right: 16,
    width: 420,
  })

  // Measure anchor position and ensure panel doesn't overflow viewport
  useEffect(() => {
    if (!isOpen) return

    const updatePosition = () => {
      if (!anchorRef.current) return
      const rect = anchorRef.current.getBoundingClientRect()
      const viewportWidth = window.innerWidth
      const isMobile = viewportWidth < 640
      const dropdownWidth = isMobile ? Math.min(380, viewportWidth - 24) : 400
      const right = isMobile ? 12 : 16

      setCoords({
        top: Math.round(rect.bottom + 12),
        right: Math.round(right),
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

  // Resolve actor avatars for notifications that have an actor_id
  useEffect(() => {
    if (!isOpen) return
    const missingActorIds = notifications
      .map((n) => n.actor_id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !actorMap[id])

    if (missingActorIds.length === 0) return

    const uniqueIds = Array.from(new Set(missingActorIds))
    void supabase
      .from('profiles')
      .select('id, full_name, display_name, member_id, avatar_url')
      .in('id', uniqueIds)
      .then(({ data }) => {
        if (!data) return
        setActorMap((prev) => {
          const next = { ...prev }
          for (const item of data) {
            next[item.id] = {
              name: item.full_name || item.display_name || item.member_id || 'Member',
              avatarUrl: item.avatar_url,
            }
          }
          return next
        })
      })
  }, [isOpen, notifications, actorMap])

  // Filter notifications by category
  const filteredNotifications = useMemo(() => {
    return notifications.filter((notif) => {
      if (activeCategory === 'unread') {
        return !notif.is_read
      }
      if (activeCategory === 'all') {
        return true
      }
      const cat = getNotificationCategory(notif.kind)
      return cat === activeCategory
    })
  }, [notifications, activeCategory])

  // Compute counts per category for the filter tabs
  const categoryCounts = useMemo(() => {
    const counts = {
      all: notifications.length,
      unread: notifications.filter((n) => !n.is_read).length,
      meeting: 0,
      event: 0,
      group_chat: 0,
      private_chat: 0,
      team_update: 0,
    }
    for (const notif of notifications) {
      const cat = getNotificationCategory(notif.kind)
      if (cat in counts) {
        counts[cat as keyof typeof counts] += 1
      }
    }
    return counts
  }, [notifications])

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    setDeletingId(id)
    try {
      await deleteNotification(id)
    } catch (err) {
      console.error('Failed to delete notification:', err)
    } finally {
      setDeletingId(null)
    }
  }

  const handleMarkRead = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    await markRead(id)
  }

  const handleNotificationClick = async (notif: InAppNotification) => {
    if (!notif.is_read) {
      await markRead(notif.id)
    }
    onClose()

    if (notif.link_path) {
      navigate(notif.link_path)
    } else {
      const cat = getNotificationCategory(notif.kind)
      if (cat === 'meeting') navigate('/meetings')
      else if (cat === 'event') navigate('/events')
      else if (cat === 'group_chat') navigate('/chat')
      else if (cat === 'private_chat') {
        if (notif.actor_id) {
          navigate(`/chat?tab=dm&partner=${notif.actor_id}`)
        } else {
          navigate('/chat?tab=dm')
        }
      } else if (cat === 'team_update') navigate('/teams')
      else navigate('/')
    }
  }

  if (!isOpen) return null

  return createPortal(
    <div
      ref={dropdownRef}
      style={{
        position: 'fixed',
        top: `${coords.top}px`,
        right: `${coords.right}px`,
        width: `${coords.width}px`,
        maxHeight: 'min(580px, calc(100vh - 100px))',
        zIndex: 99999,
      }}
      data-theme={theme}
      className="tc-notif-dropdown rounded-3xl p-4 border border-violet-500/35 bg-gradient-to-b from-[#16133a]/95 via-[#0c102c]/96 to-[#070a1e]/98 text-white shadow-[0_28px_70px_rgba(0,0,0,0.92),0_0_40px_rgba(124,58,237,0.22)] backdrop-blur-2xl animate-modal-in transition-all flex flex-col"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-violet-500/25">
        <div className="flex items-center gap-2.5">
          <img
            src="/images/team-connect-logo.jpg"
            alt="Team Connect"
            className="w-9 h-9 rounded-full object-cover border border-violet-400/40 shadow-md shrink-0 bg-[#0e1232]"
          />
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold tracking-tight text-white">
                Notifications
              </h3>
              {totalUnreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500 text-white shadow-sm animate-pulse">
                  {totalUnreadCount} new
                </span>
              )}
            </div>
            <p className="text-[11px] text-violet-200/80">
              Workspace alerts & updates
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {notifications.some((n) => !n.is_read) && (
            <button
              type="button"
              onClick={() => void markAllRead()}
              title="Mark all as read"
              className="text-xs text-cyan-300 hover:text-white hover:underline inline-flex items-center gap-1 px-2.5 py-1 rounded-full hover:bg-white/10 transition-colors font-semibold"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mark all read</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowPrefs((s) => !s)}
            title="Notification preferences"
            className="p-1.5 rounded-full hover:bg-white/10 text-violet-200 hover:text-white transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close notifications"
            className="p-1.5 rounded-full hover:bg-white/10 text-violet-200 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Preferences accordion */}
      {showPrefs && (
        <div className="my-2.5 p-3 rounded-2xl bg-[#12163b]/90 border border-violet-500/35 space-y-2 text-xs text-violet-100 shadow-inner animate-fadeIn">
          <p className="font-semibold text-white">Popup Preferences</p>
          {(
            [
              ['group_messages', 'Group Chat popups'],
              ['private_messages', 'Private Message popups'],
              ['event_reminders', 'Event & Meeting alerts'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-2 cursor-pointer text-slate-200 hover:text-white">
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
                className="accent-violet-500 rounded cursor-pointer"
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
          className="w-full mt-2.5 p-2.5 rounded-2xl bg-gradient-to-r from-violet-900/50 via-indigo-900/50 to-purple-900/40 border border-violet-400/45 text-left flex items-center justify-between gap-2 hover:from-violet-900/70 hover:to-purple-900/60 transition-all shadow-md"
        >
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-cyan-200">
            <MessageCircle className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>
              {unreadPrivateCount} unread private message{unreadPrivateCount === 1 ? '' : 's'}
            </span>
          </span>
          <span className="text-[11px] font-bold text-cyan-300 inline-flex items-center gap-0.5 shrink-0">
            Open Chat
            <ChevronRight className="w-3 h-3" />
          </span>
        </button>
      )}

      {/* Category Filter Tabs */}
      <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-2 tc-scrollbar-x select-none scroll-smooth">
        {(
          [
            { id: 'all', label: 'All', count: categoryCounts.all, icon: null },
            { id: 'unread', label: 'Unread', count: categoryCounts.unread, icon: null },
            { id: 'meeting', label: 'Meetings', count: categoryCounts.meeting, icon: Video },
            { id: 'event', label: 'Events', count: categoryCounts.event, icon: Calendar },
            { id: 'group_chat', label: 'Group Chat', count: categoryCounts.group_chat, icon: MessagesSquare },
            { id: 'private_chat', label: 'Private Chat', count: categoryCounts.private_chat, icon: MessageSquare },
            { id: 'team_update', label: 'Team Updates', count: categoryCounts.team_update, icon: UsersRound },
          ] as const
        ).map((tab) => {
          const isActive = activeCategory === tab.id
          const IconComponent = tab.icon
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveCategory(tab.id as FilterCategory)}
              className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all border ${
                isActive
                  ? 'bg-gradient-to-r from-violet-600 via-indigo-600 to-cyan-500 text-white shadow-md shadow-violet-500/35 border-violet-300/60 font-bold'
                  : 'bg-[#14183e]/80 text-violet-200 hover:text-white hover:bg-[#1f2457] border-violet-500/25 font-medium'
              }`}
            >
              {IconComponent && <IconComponent className="w-3 h-3 shrink-0" />}
              <span>{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    isActive
                      ? 'bg-black/35 text-white'
                      : 'bg-violet-950/80 text-violet-300 border border-violet-500/30'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Notifications scroll list */}
      <div className="mt-2.5 max-h-[min(440px,calc(100vh-180px))] overflow-y-auto space-y-2 pr-1.5 tc-scrollbar-y">
        {filteredNotifications.length === 0 ? (
          <div className="text-center py-10 text-violet-300/70 space-y-1.5">
            <Bell className="w-8 h-8 mx-auto opacity-50 mb-1 text-violet-400" />
            <p className="text-xs font-semibold text-white">
              {notifications.length === 0 ? 'No notifications yet' : 'No notifications in this view.'}
            </p>
            <p className="text-[11px] text-violet-200/70 max-w-xs mx-auto">
              {activeCategory === 'unread'
                ? "You're all caught up! No unread notifications."
                : notifications.length === 0
                ? 'When meetings, events, messages, or team assignments occur, they will appear here.'
                : 'Alerts, meetings, chats, and workspace events will appear here.'}
            </p>
          </div>
        ) : (
          filteredNotifications.map((notif: InAppNotification) => {
            const cat = getNotificationCategory(notif.kind)
            const actor = notif.actor_id ? actorMap[notif.actor_id] : null

            // Badge styling per category (high-contrast liquid glass)
            let badgeBg = 'bg-slate-500/20 text-slate-300 border-slate-400/30'
            let badgeLabel = 'System'
            let FallbackIcon = Bell

            if (cat === 'meeting') {
              badgeBg = 'bg-purple-500/20 text-purple-300 border-purple-400/30'
              badgeLabel = 'Meeting'
              FallbackIcon = Video
            } else if (cat === 'event') {
              badgeBg = 'bg-amber-500/20 text-amber-300 border-amber-400/30'
              badgeLabel = notif.kind === 'event_reminder' ? 'Reminder' : 'Event'
              FallbackIcon = Calendar
            } else if (cat === 'group_chat') {
              badgeBg = 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
              badgeLabel = 'Group Chat'
              FallbackIcon = MessagesSquare
            } else if (cat === 'private_chat') {
              badgeBg = 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30'
              badgeLabel = 'Private DM'
              FallbackIcon = MessageSquare
            } else if (cat === 'team_update') {
              badgeBg = 'bg-indigo-500/20 text-indigo-300 border-indigo-400/30'
              badgeLabel = 'Team'
              FallbackIcon = UsersRound
            }

            return (
              <div
                key={notif.id}
                onClick={() => void handleNotificationClick(notif)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    void handleNotificationClick(notif)
                  }
                }}
                className={`group relative w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  notif.is_read
                    ? 'bg-[#101438]/60 border-violet-500/20 text-slate-300 hover:bg-[#161a46]/80 hover:border-violet-400/35'
                    : 'bg-gradient-to-r from-[#221c54]/85 via-[#181d48]/90 to-[#101538]/90 border-violet-400/50 text-white shadow-[0_4px_20px_rgba(124,58,237,0.22)] hover:border-violet-300/70 hover:from-[#2a2266]/90'
                }`}
              >
                <div className="flex items-start gap-3">
                  {/* Avatar / Icon / Brand Logo */}
                  <div className="relative shrink-0 mt-0.5">
                    {actor ? (
                      <Avatar
                        name={actor.name}
                        src={actor.avatarUrl ?? undefined}
                        size="sm"
                      />
                    ) : cat === 'system' ? (
                      <img
                        src="/images/team-connect-logo.jpg"
                        alt="Team Connect"
                        className="w-8 h-8 rounded-full object-cover border border-violet-400/40 shadow-sm bg-[#0e1232]"
                      />
                    ) : (
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center border shadow-sm ${
                          cat === 'meeting'
                            ? 'bg-purple-500/25 border-purple-400/40 text-purple-200'
                            : cat === 'event'
                            ? 'bg-amber-500/25 border-amber-400/40 text-amber-200'
                            : cat === 'group_chat'
                            ? 'bg-emerald-500/25 border-emerald-400/40 text-emerald-200'
                            : cat === 'private_chat'
                            ? 'bg-cyan-500/25 border-cyan-400/40 text-cyan-200'
                            : 'bg-indigo-500/25 border-indigo-400/40 text-indigo-200'
                        }`}
                      >
                        <FallbackIcon className="w-4 h-4" />
                      </div>
                    )}

                    {/* Small category indicator dot/badge when actor avatar is displayed */}
                    {actor && (
                      <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-[#0c1020] border border-violet-400/30 flex items-center justify-center shadow-xs">
                        <FallbackIcon className="w-2.5 h-2.5 text-cyan-300" />
                      </span>
                    )}
                  </div>

                  {/* Body Content */}
                  <div className="flex-1 min-w-0 pr-6">
                    <div className="flex items-center gap-1.5 mb-0.5 flex-wrap">
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.2 rounded-full border ${badgeBg}`}
                      >
                        {badgeLabel}
                      </span>
                      <span className="text-[10px] text-violet-300/70 tabular-nums">
                        {formatRelativeTime(notif.created_at)}
                      </span>
                    </div>

                    <p
                      className={`text-xs font-bold leading-tight truncate ${
                        notif.is_read ? 'text-slate-200' : 'text-white'
                      }`}
                    >
                      {notif.title}
                    </p>

                    <p className="text-[11px] line-clamp-2 mt-1 leading-relaxed text-slate-300">
                      {notif.body}
                    </p>
                  </div>

                  {/* Unread dot */}
                  {!notif.is_read && (
                    <span
                      className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full shrink-0 bg-cyan-400 shadow-[0_0_8px_rgba(34,211,238,0.85)] animate-pulse"
                    />
                  )}
                </div>

                {/* Per-item action buttons */}
                <div className="mt-2 pt-2 border-t border-violet-500/20 flex items-center justify-end gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity">
                  {!notif.is_read && (
                    <button
                      type="button"
                      onClick={(e) => void handleMarkRead(e, notif.id)}
                      title="Mark as read"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-cyan-300 hover:text-white hover:bg-white/10 transition-colors"
                    >
                      <Check className="w-3 h-3 text-emerald-400" />
                      <span>Mark read</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => void handleDelete(e, notif.id)}
                    title="Delete notification"
                    disabled={deletingId === notif.id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 transition-colors disabled:opacity-50"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>,
    document.body,
  )
}
