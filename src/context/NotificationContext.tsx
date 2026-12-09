import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bell, CalendarDays, MessageCircle, MessagesSquare, UsersRound, Video, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import {
  deleteInAppNotification,
  fetchInAppNotifications,
  fetchUserPrivateMessages,
  markAllInAppNotificationsRead,
  markInAppNotificationRead,
  resolveAvatarMap,
  updateNotificationPreferences,
} from '../services/teamconnect'
import { Avatar } from '../components/ui'
import type {
  InAppNotification,
  InAppNotificationKind,
  NotificationPreferences,
} from '../types/database'

export interface QueuedToast {
  id: string
  kind: InAppNotificationKind
  title: string
  senderName: string
  senderAvatarUrl?: string | null
  preview: string
  linkPath: string
  createdAt: string
  chatType?: 'Group Chat' | 'Private Chat'
  rawNotificationId?: string
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString)
    const now = new Date()
    const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000)
    if (diffSec < 45) return 'Just now'
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
  } catch {
    return 'Recent'
  }
}

export interface NotificationContextValue {
  notifications: InAppNotification[]
  unreadInAppCount: number
  unreadPrivateCount: number
  totalUnreadCount: number
  preferences: NotificationPreferences
  updatePreferences: (next: NotificationPreferences) => Promise<void>
  markRead: (id: string) => Promise<void>
  markAllRead: () => Promise<void>
  deleteNotification: (id: string) => Promise<void>
  refreshUnreadPrivateCount: () => Promise<void>
  syncNotifications: () => Promise<void>
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(undefined)

const DEFAULT_PREFS: NotificationPreferences = {
  group_messages: true,
  private_messages: true,
  event_reminders: true,
  sound: false,
}

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { user, profile, refreshProfile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const [notifications, setNotifications] = useState<InAppNotification[]>([])
  const [unreadPrivateCount, setUnreadPrivateCount] = useState(0)

  // Sequential toast queue state
  const [toastQueue, setToastQueue] = useState<QueuedToast[]>([])
  const [currentToast, setCurrentToast] = useState<QueuedToast | null>(null)
  const [toastState, setToastState] = useState<'entering' | 'visible' | 'exiting' | 'idle'>('idle')
  const [isHovered, setIsHovered] = useState(false)
  const toastTimerRef = useRef<number | null>(null)

  // Deduplication tracking: stores IDs of notifications that have already popped as a toast
  const shownToastIdsRef = useRef<Set<string>>(new Set())

  const senderInfoCacheRef = useRef<
    Map<string, { name: string; memberId: string; avatarUrl: string | null }>
  >(new Map())

  const preferences: NotificationPreferences = useMemo(
    () => ({
      ...DEFAULT_PREFS,
      ...(profile?.notification_preferences ?? {}),
    }),
    [profile?.notification_preferences],
  )

  // Load shown toast IDs from sessionStorage for this user session
  useEffect(() => {
    if (!user?.id) return
    try {
      const raw = sessionStorage.getItem(`tc_shown_toasts_${user.id}`)
      if (raw) {
        const arr = JSON.parse(raw) as string[]
        shownToastIdsRef.current = new Set(arr)
      }
    } catch {
      // Non-fatal
    }
  }, [user?.id])

  const resolveSenderInfo = useCallback(async (senderId: string) => {
    const cached = senderInfoCacheRef.current.get(senderId)
    if (cached) return cached
    const { data } = await supabase
      .from('profiles')
      .select('member_id, full_name, display_name, avatar_url')
      .eq('id', senderId)
      .maybeSingle()

    let avatarUrl: string | null = null
    if (data?.avatar_url) {
      try {
        const map = await resolveAvatarMap([data.avatar_url])
        avatarUrl = map.get(data.avatar_url) ?? data.avatar_url
      } catch {
        avatarUrl = data.avatar_url
      }
    }

    const info = {
      name: data?.full_name || data?.display_name || data?.member_id || 'Team Member',
      memberId: data?.member_id || '',
      avatarUrl,
    }
    senderInfoCacheRef.current.set(senderId, info)
    return info
  }, [])

  // Enqueue a toast sequentially (deduplicated)
  const enqueueToast = useCallback(
    (toast: QueuedToast) => {
      if (shownToastIdsRef.current.has(toast.id)) return
      shownToastIdsRef.current.add(toast.id)

      if (user?.id) {
        try {
          const arr = Array.from(shownToastIdsRef.current).slice(-200)
          sessionStorage.setItem(`tc_shown_toasts_${user.id}`, JSON.stringify(arr))
        } catch {
          // Non-fatal
        }
      }

      setToastQueue((prev) => {
        if (prev.some((p) => p.id === toast.id)) return prev
        return [...prev, toast]
      })
    },
    [user?.id],
  )

  // Sequential Queue Runner: pulls the next toast when idle
  useEffect(() => {
    if (currentToast !== null || toastQueue.length === 0) return

    const [nextToast, ...remaining] = toastQueue
    setToastQueue(remaining)
    setCurrentToast(nextToast)
    setToastState('entering')

    const enterTimer = window.setTimeout(() => {
      setToastState('visible')
    }, 100)

    return () => {
      window.clearTimeout(enterTimer)
    }
  }, [currentToast, toastQueue])

  // Timer for active toast: 1800ms duration, pauses on hover!
  useEffect(() => {
    if (toastState !== 'visible' || !currentToast) return

    if (isHovered) {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
        toastTimerRef.current = null
      }
      return
    }

    toastTimerRef.current = window.setTimeout(() => {
      setToastState('exiting')
    }, 1800)

    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current)
        toastTimerRef.current = null
      }
    }
  }, [toastState, currentToast, isHovered])

  // Exiting animation transition
  useEffect(() => {
    if (toastState !== 'exiting') return

    const exitTimer = window.setTimeout(() => {
      setCurrentToast(null)
      setToastState('idle')
      setIsHovered(false)
    }, 200)

    return () => {
      window.clearTimeout(exitTimer)
    }
  }, [toastState])

  const refreshUnreadPrivateCount = useCallback(async () => {
    if (!user?.id) {
      setUnreadPrivateCount(0)
      return
    }
    try {
      const msgs = await fetchUserPrivateMessages(user.id)
      const count = msgs.filter((m) => m.recipient_id === user.id && !m.is_read).length
      setUnreadPrivateCount(count)
    } catch {
      // Non-fatal
    }
  }, [user?.id])

  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, is_read: true, read_at: new Date().toISOString() } : n)),
    )
    try {
      await markInAppNotificationRead(id)
    } catch {
      // Non-fatal
    }
  }, [])

  const markAllRead = useCallback(async () => {
    if (!user?.id) return
    const nowIso = new Date().toISOString()
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true, read_at: nowIso })))
    try {
      await markAllInAppNotificationsRead(user.id)
    } catch {
      // Non-fatal
    }
  }, [user?.id])

  const deleteNotification = useCallback(
    async (id: string) => {
      let rollbackList: InAppNotification[] = []
      setNotifications((prev) => {
        rollbackList = prev
        return prev.filter((n) => n.id !== id)
      })

      try {
        await deleteInAppNotification(id)
      } catch (err) {
        console.error('Failed to persist notification deletion:', err)
        // Rollback state immediately
        setNotifications(rollbackList)
        throw err
      }
    },
    [],
  )

  const updatePreferences = useCallback(
    async (next: NotificationPreferences) => {
      if (!user?.id) return
      await updateNotificationPreferences(user.id, next)
      await refreshProfile()
    },
    [refreshProfile, user?.id],
  )

  // Synchronization function for unread notifications (login & online reconnect)
  const syncNotifications = useCallback(async () => {
    if (!user?.id) return
    try {
      const [notifs, privMsgs] = await Promise.all([
        fetchInAppNotifications(user.id, 50),
        fetchUserPrivateMessages(user.id),
      ])
      setNotifications(notifs)
      setUnreadPrivateCount(
        privMsgs.filter((m) => m.recipient_id === user.id && !m.is_read).length,
      )

      // Identify unread notifications created while offline
      const unread = notifs.filter((n) => !n.is_read)
      if (unread.length > 0) {
        // Chronological order: oldest unread first
        const sorted = [...unread].sort(
          (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
        )

        for (const item of sorted) {
          if (shownToastIdsRef.current.has(item.id)) continue

          // Respect preferences
          if (item.kind === 'event_reminder' && !preferences.event_reminders) continue
          if ((item.kind === 'group_message' || item.kind === 'group_chat') && !preferences.group_messages) continue
          if ((item.kind === 'private_message' || item.kind === 'private_chat') && !preferences.private_messages) continue

          const isDm = item.kind === 'private_chat' || item.kind === 'private_message'
          const isGm = item.kind === 'group_chat' || item.kind === 'group_message'
          const actor = item.actor_id ? await resolveSenderInfo(item.actor_id) : null

          enqueueToast({
            id: item.id,
            rawNotificationId: item.id,
            kind: item.kind,
            title: item.title,
            preview: item.body,
            senderName: actor?.name || (isDm ? 'Member' : isGm ? 'Group' : 'Team Connect'),
            senderAvatarUrl: actor?.avatarUrl,
            chatType: isDm ? 'Private Chat' : isGm ? 'Group Chat' : undefined,
            linkPath: item.link_path || (item.kind === 'meeting' ? '/meetings' : '/events'),
            createdAt: item.created_at,
          })
        }
      }
    } catch {
      // Non-fatal
    }
  }, [enqueueToast, preferences.event_reminders, preferences.group_messages, preferences.private_messages, resolveSenderInfo, user?.id])

  // Login initialization & Realtime listener
  useEffect(() => {
    if (!user?.id) {
      setNotifications([])
      setUnreadPrivateCount(0)
      setToastQueue([])
      setCurrentToast(null)
      return
    }

    let isSubscribed = true

    // 1. Automatic Login Notification Sync
    void syncNotifications()

    // 2. Reconnection handler
    const handleOnline = () => {
      void syncNotifications()
    }
    window.addEventListener('online', handleOnline)

    // 3. Supabase Realtime Subscription for in_app_notifications
    const channel = supabase
      .channel(`tc-notifications-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'in_app_notifications',
          filter: `user_id=eq.${user.id}`,
        },
        async (payload) => {
          if (!isSubscribed) return
          const notif = payload.new as InAppNotification
          if (!notif) return

          // Update notifications state immediately
          setNotifications((prev) => {
            if (prev.some((n) => n.id === notif.id)) return prev
            return [notif, ...prev].slice(0, 50)
          })

          // Filter by user notification preferences
          if (notif.kind === 'event_reminder' && !preferences.event_reminders) return
          if ((notif.kind === 'group_message' || notif.kind === 'group_chat') && !preferences.group_messages) return
          if ((notif.kind === 'private_message' || notif.kind === 'private_chat') && !preferences.private_messages) return

          // If user is currently looking at this active DM conversation, suppress toast
          if (
            (notif.kind === 'private_chat' || notif.kind === 'private_message') &&
            notif.actor_id &&
            location.pathname === '/chat' &&
            (location.search.includes(`partner=${notif.actor_id}`) ||
              location.search.includes(`dm=${notif.actor_id}`))
          ) {
            return
          }

          // If user is actively in Group Chat, suppress group toast
          if (
            (notif.kind === 'group_chat' || notif.kind === 'group_message') &&
            location.pathname === '/chat' &&
            !location.search.includes('dm=') &&
            !location.search.includes('partner=')
          ) {
            return
          }

          const isDm = notif.kind === 'private_chat' || notif.kind === 'private_message'
          const isGm = notif.kind === 'group_chat' || notif.kind === 'group_message'
          const actor = notif.actor_id ? await resolveSenderInfo(notif.actor_id) : null

          enqueueToast({
            id: notif.id,
            rawNotificationId: notif.id,
            kind: notif.kind,
            title: notif.title,
            preview: notif.body,
            senderName: actor?.name || (isDm ? 'Member' : isGm ? 'Group' : 'Team Connect'),
            senderAvatarUrl: actor?.avatarUrl,
            chatType: isDm ? 'Private Chat' : isGm ? 'Group Chat' : undefined,
            linkPath: notif.link_path || (notif.kind === 'meeting' ? '/meetings' : '/events'),
            createdAt: notif.created_at,
          })
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'in_app_notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (!isSubscribed) return
          const updated = payload.new as InAppNotification
          if (!updated) return
          setNotifications((prev) =>
            prev.map((n) => (n.id === updated.id ? { ...n, ...updated } : n)),
          )
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'in_app_notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (!isSubscribed) return
          const old = payload.old as { id?: string }
          if (!old?.id) return
          setNotifications((prev) => prev.filter((n) => n.id !== old.id))
        },
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'private_messages',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          if (!isSubscribed) return
          void refreshUnreadPrivateCount()
        },
      )
      .subscribe()

    return () => {
      isSubscribed = false
      window.removeEventListener('online', handleOnline)
      void supabase.removeChannel(channel)
    }
  }, [
    enqueueToast,
    location.pathname,
    location.search,
    preferences.event_reminders,
    preferences.group_messages,
    preferences.private_messages,
    refreshUnreadPrivateCount,
    resolveSenderInfo,
    syncNotifications,
    user?.id,
  ])

  // Toast Click Handler: opens related page & marks read if user explicitly clicks
  const handleToastClick = async (toast: QueuedToast) => {
    if (toast.rawNotificationId) {
      await markRead(toast.rawNotificationId)
    }
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToastState('exiting')
    navigate(toast.linkPath)
  }

  // Toast Close Handler: dismisses toast without marking read in database
  const handleToastDismiss = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    setToastState('exiting')
  }

  const unreadInAppCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  )

  const totalUnreadCount = unreadInAppCount + unreadPrivateCount

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadInAppCount,
        unreadPrivateCount,
        totalUnreadCount,
        preferences,
        updatePreferences,
        markRead,
        markAllRead,
        deleteNotification,
        refreshUnreadPrivateCount,
        syncNotifications,
      }}
    >
      {children}

      {/* Sequential Bottom-Right Popup Toast System */}
      {currentToast && (
        <div
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 right-3 sm:right-6 z-[95] pointer-events-none select-none max-w-sm w-[calc(100vw-1.5rem)]"
        >
          <div
            className={`pointer-events-auto bg-gradient-to-br from-[#1b1748]/96 via-[#101438]/96 to-[#090d26]/98 border border-violet-400/40 shadow-[0_20px_50px_rgba(0,0,0,0.92),0_0_30px_rgba(124,58,237,0.25)] backdrop-blur-xl rounded-2xl p-3.5 cursor-pointer transition-all duration-200 group ${
              toastState === 'visible'
                ? 'animate-toast-popup-in opacity-100 scale-100'
                : toastState === 'entering'
                ? 'opacity-0 translate-y-4 scale-95'
                : 'animate-toast-drop-out opacity-0 pointer-events-none'
            }`}
            onClick={() => void handleToastClick(currentToast)}
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
          >
            {/* Header: Category Badge, Timestamp, More Indicator, Close Button */}
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-violet-500/20">
              <div className="flex items-center gap-1.5">
                {currentToast.chatType ? (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                      currentToast.chatType === 'Private Chat'
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-400/35'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                    }`}
                  >
                    {currentToast.chatType === 'Private Chat' ? (
                      <MessageCircle className="w-3 h-3" />
                    ) : (
                      <MessagesSquare className="w-3 h-3" />
                    )}
                    {currentToast.chatType}
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                      currentToast.kind === 'meeting'
                        ? 'bg-purple-500/20 text-purple-300 border-purple-400/35'
                        : currentToast.kind === 'team_update'
                        ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/35'
                        : 'bg-amber-500/20 text-amber-300 border-amber-400/35'
                    }`}
                  >
                    {currentToast.kind === 'meeting' ? (
                      <Video className="w-3 h-3" />
                    ) : currentToast.kind === 'team_update' ? (
                      <UsersRound className="w-3 h-3" />
                    ) : (
                      <CalendarDays className="w-3 h-3" />
                    )}
                    {currentToast.kind === 'meeting'
                      ? 'Meeting'
                      : currentToast.kind === 'team_update'
                      ? 'Team'
                      : 'Event'}
                  </span>
                )}

                <span className="text-[10px] text-violet-300/70 tabular-nums">
                  {formatRelativeTime(currentToast.createdAt)}
                </span>

                {toastQueue.length > 0 && (
                  <span className="text-[9px] font-semibold text-violet-300 bg-violet-950/70 px-1.5 py-0.2 rounded-full border border-violet-500/30">
                    +{toastQueue.length} more
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={handleToastDismiss}
                className="p-1 rounded-full text-violet-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Body: Avatar / Icon, Sender, Title, Preview */}
            <div className="flex items-start gap-2.5">
              <div className="shrink-0 mt-0.5">
                {currentToast.senderName ? (
                  <Avatar
                    name={currentToast.senderName}
                    src={currentToast.senderAvatarUrl ?? undefined}
                    size="sm"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-violet-600/30 border border-violet-400/40 flex items-center justify-center text-cyan-200">
                    <Bell className="w-4 h-4 text-violet-300" />
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {currentToast.title}
                </p>
                <p className="text-[11px] text-slate-200 line-clamp-2 mt-0.5 leading-relaxed break-words">
                  {currentToast.preview}
                </p>
                <div className="mt-1.5 flex items-center gap-1 text-[10px] font-semibold text-cyan-300 group-hover:underline">
                  <Bell className="w-3 h-3" />
                  <span>Click to open</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </NotificationContext.Provider>
  )
}
