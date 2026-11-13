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
import { Bell, CalendarDays, MessageCircle, MessageSquare, UsersRound, Video, X } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import {
  deleteInAppNotification,
  fetchInAppNotifications,
  fetchUserPrivateMessages,
  markAllInAppNotificationsRead,
  markInAppNotificationRead,
  updateNotificationPreferences,
} from '../services/teamconnect'
import type {
  GroupMessage,
  InAppNotification,
  NotificationPreferences,
  PrivateMessage,
} from '../types/database'

export interface PopupToast {
  id: string
  kind: 'group_message' | 'private_message' | 'event_reminder' | 'meeting' | 'team_update' | 'event'
  title: string
  preview: string
  linkPath: string
  createdAt: string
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
  const [popups, setPopups] = useState<PopupToast[]>([])
  const seenIdsRef = useRef<Set<string>>(new Set())
  const senderNameCacheRef = useRef<Map<string, { name: string; memberId: string }>>(new Map())

  const preferences: NotificationPreferences = useMemo(
    () => ({
      ...DEFAULT_PREFS,
      ...(profile?.notification_preferences ?? {}),
    }),
    [profile?.notification_preferences],
  )

  const resolveSenderLabel = useCallback(async (senderId: string) => {
    const cached = senderNameCacheRef.current.get(senderId)
    if (cached) return cached
    const { data } = await supabase
      .from('profiles')
      .select('member_id, full_name, display_name')
      .eq('id', senderId)
      .maybeSingle()
    const info = {
      name: data?.full_name || data?.display_name || data?.member_id || 'Team Member',
      memberId: data?.member_id || '',
    }
    senderNameCacheRef.current.set(senderId, info)
    return info
  }, [])

  const pushPopup = useCallback((popup: PopupToast) => {
    if (seenIdsRef.current.has(popup.id)) return
    seenIdsRef.current.add(popup.id)
    setPopups((prev) => [popup, ...prev].slice(0, 4))

    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== popup.id))
    }, 7000)
  }, [])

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

  useEffect(() => {
    if (!user?.id) {
      setNotifications([])
      setUnreadPrivateCount(0)
      setPopups([])
      return
    }

    let cancelled = false

    async function loadInitial() {
      if (!user?.id) return
      try {
        const [notifs, privMsgs] = await Promise.all([
          fetchInAppNotifications(user.id, 40),
          fetchUserPrivateMessages(user.id),
        ])
        if (cancelled) return
        setNotifications(notifs)
        setUnreadPrivateCount(
          privMsgs.filter((m) => m.recipient_id === user.id && !m.is_read).length,
        )
      } catch {
        // Non-fatal
      }
    }

    void loadInitial()

    const channel = supabase
      .channel(`tc-notifications-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'group_messages' },
        (payload) => {
          const msg = payload.new as GroupMessage
          if (!msg || msg.sender_id === user.id) return
          if (!preferences.group_messages) return
          const isViewingGroupChat =
            location.pathname === '/chat' && !location.search.includes('dm=')
          if (isViewingGroupChat) return

          void resolveSenderLabel(msg.sender_id).then((sender) => {
            const label = sender.memberId ? `${sender.name} (${sender.memberId})` : sender.name
            pushPopup({
              id: `gm:${msg.id}`,
              kind: 'group_message',
              title: `Group Chat • ${label}`,
              preview: msg.content.slice(0, 90),
              linkPath: '/chat',
              createdAt: msg.created_at,
            })
          })
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'private_messages',
          filter: `recipient_id=eq.${user.id}`,
        },
        (payload) => {
          const msg = payload.new as PrivateMessage
          if (!msg || msg.sender_id === user.id) return
          setUnreadPrivateCount((c) => c + 1)
          if (!preferences.private_messages) return
          const activeDmMatch = location.pathname === '/chat' && location.search.includes(`dm=${msg.sender_id}`)
          if (activeDmMatch) return

          void resolveSenderLabel(msg.sender_id).then((sender) => {
            const label = sender.memberId ? `${sender.name} (${sender.memberId})` : sender.name
            pushPopup({
              id: `pm:${msg.id}`,
              kind: 'private_message',
              title: `Private Message • ${label}`,
              preview: msg.content.slice(0, 90),
              linkPath: `/chat?dm=${msg.sender_id}`,
              createdAt: msg.created_at,
            })
          })
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'private_messages',
          filter: `recipient_id=eq.${user.id}`,
        },
        () => {
          void refreshUnreadPrivateCount()
        },
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'in_app_notifications',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const notif = payload.new as InAppNotification
          if (!notif) return
          setNotifications((prev) => {
            if (prev.some((n) => n.id === notif.id)) return prev
            return [notif, ...prev].slice(0, 50)
          })
          if (notif.kind === 'event_reminder' && !preferences.event_reminders) return
          if ((notif.kind === 'group_message' || notif.kind === 'group_chat') && !preferences.group_messages) return
          if ((notif.kind === 'private_message' || notif.kind === 'private_chat') && !preferences.private_messages) return

          const toastKind = notif.kind === 'meeting'
            ? 'meeting'
            : notif.kind === 'team_update'
            ? 'team_update'
            : (notif.kind === 'event' || notif.kind === 'event_reminder')
            ? 'event_reminder'
            : (notif.kind === 'private_chat' || notif.kind === 'private_message')
            ? 'private_message'
            : 'group_message'

          pushPopup({
            id: `notif:${notif.id}`,
            kind: toastKind,
            title: notif.title,
            preview: notif.body,
            linkPath: notif.link_path || (toastKind === 'meeting' ? '/meetings' : '/events'),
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
          const old = payload.old as { id?: string }
          if (!old?.id) return
          setNotifications((prev) => prev.filter((n) => n.id !== old.id))
        },
      )
      .subscribe()

    return () => {
      cancelled = true
      void supabase.removeChannel(channel)
    }
  }, [
    location.pathname,
    location.search,
    preferences.event_reminders,
    preferences.group_messages,
    preferences.private_messages,
    pushPopup,
    refreshUnreadPrivateCount,
    resolveSenderLabel,
    user?.id,
  ])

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

  const deleteNotification = useCallback(async (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id))
    try {
      await deleteInAppNotification(id)
    } catch {
      // Non-fatal
    }
  }, [])

  const updatePreferences = useCallback(
    async (next: NotificationPreferences) => {
      if (!user?.id) return
      await updateNotificationPreferences(user.id, next)
      await refreshProfile()
    },
    [refreshProfile, user?.id],
  )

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
      }}
    >
      {children}

      {/* Real-time Floating Popup Notifications */}
      {popups.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 right-3 sm:right-5 z-[60] flex flex-col gap-2.5 w-[calc(100vw-1.5rem)] max-w-sm pointer-events-none"
        >
          {popups.map((popup) => (
            <div
              key={popup.id}
              className="pointer-events-auto glass-navy rounded-2xl p-3.5 border border-white/30 shadow-2xl flex items-start gap-3 animate-modal-in cursor-pointer hover:border-cyan-300/60 transition-colors"
              onClick={() => {
                setPopups((prev) => prev.filter((p) => p.id !== popup.id))
                navigate(popup.linkPath)
              }}
            >
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-400/30 to-violet-500/35 border border-white/25 flex items-center justify-center shrink-0 text-cyan-200">
                {popup.kind === 'meeting' ? (
                  <Video className="w-4 h-4 text-purple-300" />
                ) : popup.kind === 'team_update' ? (
                  <UsersRound className="w-4 h-4 text-indigo-300" />
                ) : popup.kind === 'private_message' ? (
                  <MessageCircle className="w-4 h-4 text-sky-300" />
                ) : popup.kind === 'event_reminder' || popup.kind === 'event' ? (
                  <CalendarDays className="w-4 h-4 text-amber-300" />
                ) : (
                  <MessageSquare className="w-4 h-4 text-emerald-300" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-white truncate">{popup.title}</p>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={(e) => {
                      e.stopPropagation()
                      setPopups((prev) => prev.filter((p) => p.id !== popup.id))
                    }}
                    className="p-0.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-slate-200 line-clamp-2 mt-0.5">{popup.preview}</p>
                <p className="text-[10px] text-cyan-200 mt-1 flex items-center gap-1">
                  <Bell className="w-3 h-3" />
                  Click to open
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </NotificationContext.Provider>
  )
}
