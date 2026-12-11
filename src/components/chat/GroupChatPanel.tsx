import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Loader2,
  Lock,
  MessageSquare,
  Send,
  Trash2,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  PresenceBadge,
  Skeleton,
  ToastBanner,
} from '../ui'
import { useAuth } from '../../hooks/useAuth'
import { useTheme } from '../../hooks/useTheme'
import { supabase } from '../../lib/supabase'
import {
  deleteGroupMessage,
  fetchGroupMessages,
  fetchMemberDirectory,
  sendGroupMessage,
  subscribeToGroupMessages,
} from '../../services/teamconnect'
import type { GroupMessageWithSender, MemberDirectoryItem } from '../../types/database'

interface GroupChatPanelProps {
  compact?: boolean
}

export default function GroupChatPanel({ compact = false }: GroupChatPanelProps) {
  const { user, role } = useAuth()
  const { theme } = useTheme()
  const isLight = theme === 'light'
  const navigate = useNavigate()
  const isAdmin = role === 'admin'

  const [messages, setMessages] = useState<GroupMessageWithSender[]>([])
  const [hasMore, setHasMore] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [messageToDelete, setMessageToDelete] = useState<GroupMessageWithSender | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [directoryMembers, setDirectoryMembers] = useState<MemberDirectoryItem[]>([])

  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let active = true
    fetchMemberDirectory({ includeAllStatuses: false })
      .then((list) => {
        if (active) setDirectoryMembers(list)
      })
      .catch(() => {
        // Ignore directory preload errors in group chat composer
      })
    return () => {
      active = false
    }
  }, [])

  const mentionMatch = useMemo(() => {
    const match = draft.match(/(?:^|\s)@([a-zA-Z0-9_-]*)$/)
    return match ? match[1].toLowerCase() : null
  }, [draft])

  const mentionSuggestions = useMemo(() => {
    if (mentionMatch === null) return []
    return directoryMembers
      .filter((m) => {
        if (m.id === user?.id) return false
        if (!mentionMatch) return true
        return (
          m.member_id.toLowerCase().includes(mentionMatch) ||
          m.full_name.toLowerCase().includes(mentionMatch) ||
          (m.display_name ?? '').toLowerCase().includes(mentionMatch)
        )
      })
      .slice(0, 6)
  }, [directoryMembers, mentionMatch, user?.id])

  const loadInitialMessages = useCallback(async () => {
    try {
      setError(null)
      const res = await fetchGroupMessages({ limit: 30 })
      setMessages(res.messages)
      setHasMore(res.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load group messages.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadInitialMessages()
  }, [loadInitialMessages])

  useEffect(() => {
    const profileChannel = supabase
      .channel('tc-profiles-group-sync')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        () => {
          void fetchMemberDirectory({ includeAllStatuses: false }).then((list) => {
            setDirectoryMembers(list)
          })
          void loadInitialMessages()
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(profileChannel)
    }
  }, [loadInitialMessages])

  useEffect(() => {
    const channel = subscribeToGroupMessages({
      onInsert: (incoming) => {
        setMessages((prev) => {
          if (prev.some((m) => m.id === incoming.id)) {
            return prev
          }
          return [...prev, incoming]
        })
        setTimeout(() => {
          const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia('(prefers-reduced-motion: reduce)').matches
          bottomRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' })
        }, 50)
      },
      onDelete: (deletedId) => {
        setMessages((prev) => prev.filter((m) => m.id !== deletedId))
      },
    })

    return () => {
      void channel.unsubscribe()
    }
  }, [])

  async function handleLoadOlder() {
    if (messages.length === 0) return
    try {
      setLoadingOlder(true)
      setError(null)
      const oldestTimestamp = messages[0].created_at
      const res = await fetchGroupMessages({
        limit: 30,
        beforeTimestamp: oldestTimestamp,
      })
      setMessages((prev) => {
        const existingIds = new Set(prev.map((m) => m.id))
        const olderUnique = res.messages.filter((m) => !existingIds.has(m.id))
        return [...olderUnique, ...prev]
      })
      setHasMore(res.hasMore)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load older messages.')
    } finally {
      setLoadingOlder(false)
    }
  }

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = draft.trim()
    if (!trimmed) return

    if (trimmed.length > 1000) {
      setError('Messages cannot exceed 1000 characters.')
      return
    }

    try {
      setSending(true)
      setError(null)
      await sendGroupMessage(trimmed)
      setDraft('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.')
    } finally {
      setSending(false)
    }
  }

  async function handleConfirmDelete() {
    if (!user || !messageToDelete) return
    try {
      setDeleting(true)
      setError(null)
      await deleteGroupMessage(user.id, messageToDelete.id)
      setMessages((prev) => prev.filter((m) => m.id !== messageToDelete.id))
      setMessageToDelete(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete message.')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Card padding="none" className="flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/15 flex items-center justify-between gap-3 bg-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-violet-400/35 to-cyan-400/30 border border-white/35 text-cyan-100 flex items-center justify-center shadow-[inset_0_1px_0_rgba(255,255,255,0.45)]">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold text-white">All Members Group</h2>
            <p className="text-xs text-slate-200">
              Real-time organization chat for approved members and administrators
            </p>
          </div>
        </div>
        <Badge variant="success">Live</Badge>
      </div>

      {error && (
        <div className="mx-5 mt-4">
          <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {/* Message List */}
      <div
        className={`flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-gradient-to-b from-white/[0.03] to-transparent ${
          compact ? 'h-80' : 'min-h-[360px] max-h-[60vh]'
        }`}
      >
        {hasMore && (
          <div className="flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loadingOlder}
              onClick={() => void handleLoadOlder()}
            >
              {loadingOlder ? 'Loading history...' : 'Load older messages'}
            </Button>
          </div>
        )}

        {loading ? (
          <div className="space-y-4 py-4">
            <div className="flex items-start gap-3">
              <Skeleton className="w-8 h-8 rounded-full shrink-0" />
              <div className="space-y-1.5 w-2/3">
                <Skeleton className="w-28 h-3" />
                <Skeleton className="w-full h-12 rounded-2xl" />
              </div>
            </div>
            <div className="flex items-start gap-3 flex-row-reverse">
              <Skeleton className="w-8 h-8 rounded-full shrink-0" />
              <div className="space-y-1.5 w-1/2 items-end flex flex-col">
                <Skeleton className="w-24 h-3" />
                <Skeleton className="w-full h-10 rounded-2xl" />
              </div>
            </div>
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<MessageSquare className="w-7 h-7" />}
            title="No messages yet"
            description="Start the conversation in All Members Group!"
          />
        ) : (
          messages.map((msg) => {
            const isOwn = user?.id === msg.sender_id
            return (
              <div
                key={msg.id}
                className={`animate-modal-in flex items-start gap-3 ${isOwn ? 'flex-row-reverse' : ''}`}
              >
                <Avatar
                  name={msg.sender_name}
                  src={msg.sender_avatar_url ?? undefined}
                  size="sm"
                />
                <div
                  className={`max-w-[82%] sm:max-w-[70%] space-y-1 ${
                    isOwn ? 'items-end text-right' : ''
                  }`}
                >
                  <div
                    className={`flex items-center gap-2 text-xs ${
                      isLight ? 'text-[#405477]' : 'text-slate-200'
                    } ${isOwn ? 'justify-end' : ''}`}
                  >
                    <span className={`font-semibold ${isLight ? 'text-[#172554]' : 'text-white'}`}>
                      {msg.sender_name}
                    </span>
                    {msg.sender_member_id && (
                      <span className={`text-[11px] font-medium ${isLight ? 'text-[#172554]' : 'text-cyan-200'}`}>
                        ({msg.sender_member_id})
                      </span>
                    )}
                    <span className={`text-[11px] tabular-nums ${isLight ? 'text-[#405477]' : 'text-slate-300'}`}>
                      {new Date(msg.created_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  <div className={`flex items-start gap-2 ${isOwn ? 'flex-row-reverse' : ''}`}>
                    <div
                      className={`px-4 py-2.5 rounded-2xl text-sm whitespace-pre-wrap break-words backdrop-blur-md border ${
                        isOwn
                          ? 'bg-gradient-to-br from-violet-600 via-indigo-600 to-blue-600 text-white border-white/40 rounded-tr-sm shadow-[0_10px_24px_-8px_rgba(109,74,255,0.5),inset_0_1px_0_rgba(255,255,255,0.45)]'
                          : isLight
                          ? 'bg-[linear-gradient(135deg,#D5E9FF_0%,#DCD5FF_100%)] border-[#A9CCFF] text-[#172554] rounded-tl-sm shadow-sm'
                          : 'bg-white/14 border-white/25 text-white rounded-tl-sm shadow-[0_8px_20px_-8px_rgba(3,6,20,0.5),inset_0_1px_0_rgba(255,255,255,0.3)]'
                      }`}
                    >
                      {msg.content}
                    </div>

                    {(isAdmin || isOwn) && (
                      <button
                        type="button"
                        onClick={() => setMessageToDelete(msg)}
                        className={`min-h-[38px] min-w-[38px] flex items-center justify-center rounded-full transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                          isLight
                            ? 'text-slate-600 hover:text-rose-700 hover:bg-rose-500/20'
                            : 'text-slate-200 hover:text-rose-200 hover:bg-rose-500/25'
                        }`}
                        title={isOwn ? 'Delete my message' : 'Delete message (Admin)'}
                        aria-label="Delete message"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Floating Glass Pill Composer */}
      <form
        onSubmit={handleSend}
        className={`relative p-3.5 sm:p-4 border-t space-y-2 ${
          isLight
            ? 'border-[#A9CCFF] bg-[linear-gradient(90deg,rgba(185,220,255,0.7)_0%,rgba(220,213,255,0.65)_52%,rgba(246,213,237,0.7)_100%)]'
            : 'border-white/15 bg-white/[0.06]'
        }`}
      >
        {mentionSuggestions.length > 0 && (
          <div
            className={`absolute left-3.5 right-3.5 bottom-full mb-2 rounded-2xl border backdrop-blur-xl shadow-2xl overflow-hidden z-20 ${
              isLight
                ? 'border-[#A9CCFF] bg-[linear-gradient(155deg,#D5E9FF_0%,#DCD5FF_55%,#F6D5ED_100%)] text-[#172554]'
                : 'border-white/25 bg-[#0b1730]/95 text-white'
            }`}
          >
            <div
              className={`px-3.5 py-2 border-b flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider ${
                isLight ? 'border-[#A9CCFF] text-[#172554]' : 'border-white/15 text-sky-200'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Lock className="w-3 h-3" />
                Open Private 1-on-1 Chat
              </span>
              <span className={`font-normal normal-case ${isLight ? 'text-[#405477]' : 'text-slate-300'}`}>
                Click a member
              </span>
            </div>
            <div className={`max-h-56 overflow-y-auto divide-y ${isLight ? 'divide-[#A9CCFF]/60' : 'divide-white/10'}`}>
              {mentionSuggestions.map((member) => (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => {
                    setDraft('')
                    navigate(`/chat?tab=dm&dm=${encodeURIComponent(member.id)}`)
                  }}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 transition-colors text-left ${
                    isLight ? 'hover:bg-[#B9DCFF]/75' : 'hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar src={member.avatar_url ?? undefined} name={member.full_name} size="sm" />
                    <div className="min-w-0">
                      <p className={`text-sm font-medium truncate ${isLight ? 'text-[#172554]' : 'text-white'}`}>
                        {member.full_name}
                      </p>
                      <p className={`text-xs font-mono ${isLight ? 'text-[#405477]' : 'text-sky-200'}`}>
                        @{member.member_id}
                      </p>
                    </div>
                  </div>
                  <PresenceBadge
                    userId={member.id}
                    isOnline={member.is_online}
                    lastSeenAt={member.last_seen_at}
                    compact
                  />
                </button>
              ))}
            </div>
          </div>
        )}

        <div
          className={`flex items-center gap-2 rounded-full p-1.5 border ${
            isLight
              ? 'bg-[#D5E9FF]/95 border-[#A9CCFF] shadow-sm'
              : 'bg-white/12 border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.32)]'
          }`}
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            aria-label="Write a message to All Members Group"
            placeholder="Write a message or type @MemberID for private chat..."
            className={`flex-1 bg-transparent px-3.5 py-2 text-sm focus:outline-none ${
              isLight ? 'text-[#172554] placeholder-[#405477]' : 'text-white placeholder-slate-300'
            }`}
            disabled={sending}
          />
          <Button
            type="submit"
            disabled={sending || draft.trim().length === 0}
            icon={
              sending ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )
            }
          >
            Send
          </Button>
        </div>
        <div
          className={`flex justify-between gap-2 text-[11px] px-2 md:pr-16 ${
            isLight ? 'text-[#405477]' : 'text-slate-200'
          }`}
        >
          <span>Messages are visible only to approved TeamConnect members and admins.</span>
          <span className="tabular-nums font-medium shrink-0">{draft.length}/1000</span>
        </div>
      </form>

      <ConfirmDialog
        isOpen={Boolean(messageToDelete)}
        onClose={() => setMessageToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Group Message"
        recordLabel={
          messageToDelete
            ? `${messageToDelete.sender_name}: "${messageToDelete.content.slice(0, 60)}"`
            : ''
        }
        description="This will permanently remove the selected message from All Members Group."
        loading={deleting}
      />
    </Card>
  )
}
