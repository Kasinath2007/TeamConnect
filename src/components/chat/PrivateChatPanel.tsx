import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Lock, MessageCircle, Search, Send, ShieldAlert, Trash2 } from 'lucide-react'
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
import { useNotifications } from '../../hooks/useNotifications'
import { supabase } from '../../lib/supabase'
import {
  deletePrivateMessage,
  fetchMemberDirectory,
  fetchPrivateConversation,
  fetchUserPrivateMessages,
  markPrivateConversationRead,
  sendPrivateMessage,
} from '../../services/teamconnect'
import type { MemberDirectoryItem, PrivateMessage } from '../../types/database'

interface PrivateChatPanelProps {
  initialPeerId?: string | null
}

export default function PrivateChatPanel({ initialPeerId }: PrivateChatPanelProps) {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const { refreshUnreadPrivateCount } = useNotifications()

  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [allDirectory, setAllDirectory] = useState<MemberDirectoryItem[]>([])
  const [allMessages, setAllMessages] = useState<PrivateMessage[]>([])
  const [selectedPeerId, setSelectedPeerId] = useState<string | null>(initialPeerId ?? null)
  const [conversation, setConversation] = useState<PrivateMessage[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [draft, setDraft] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingThread, setLoadingThread] = useState(false)
  const [sending, setSending] = useState(false)
  const [messageToDelete, setMessageToDelete] = useState<PrivateMessage | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (initialPeerId) {
      setSelectedPeerId(initialPeerId)
    }
  }, [initialPeerId])

  const loadDirectoryAndInbox = useCallback(async () => {
    if (!user?.id) return
    try {
      setError(null)
      const [dir, msgs] = await Promise.all([
        fetchMemberDirectory({ includeAllStatuses: false }),
        fetchUserPrivateMessages(user.id),
      ])
      setAllDirectory(dir)
      setMembers(dir.filter((m) => m.id !== user.id))
      setAllMessages(msgs)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load direct messages.')
    } finally {
      setLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    void loadDirectoryAndInbox()
  }, [loadDirectoryAndInbox])

  const loadConversation = useCallback(
    async (peerId: string) => {
      if (!user?.id) return
      try {
        setLoadingThread(true)
        const thread = await fetchPrivateConversation(user.id, peerId)
        setConversation(thread)
        await markPrivateConversationRead(user.id, peerId)
        setAllMessages((prev) =>
          prev.map((m) =>
            m.sender_id === peerId && m.recipient_id === user.id
              ? { ...m, is_read: true }
              : m,
          ),
        )
        void refreshUnreadPrivateCount()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load conversation.')
      } finally {
        setLoadingThread(false)
        setTimeout(() => {
          bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
        }, 60)
      }
    },
    [refreshUnreadPrivateCount, user?.id],
  )

  useEffect(() => {
    if (selectedPeerId) {
      void loadConversation(selectedPeerId)
    } else {
      setConversation([])
    }
  }, [loadConversation, selectedPeerId])

  useEffect(() => {
    if (!user?.id) return
    const channel = supabase
      .channel(`tc-dm-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'private_messages' },
        (payload) => {
          const msg = payload.new as PrivateMessage
          if (!msg) return
          if (msg.sender_id !== user.id && msg.recipient_id !== user.id) return

          setAllMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev
            return [msg, ...prev]
          })

          const isCurrentPeer =
            selectedPeerId &&
            ((msg.sender_id === user.id && msg.recipient_id === selectedPeerId) ||
              (msg.sender_id === selectedPeerId && msg.recipient_id === user.id))

          if (isCurrentPeer) {
            setConversation((prev) => {
              if (prev.some((m) => m.id === msg.id)) return prev
              return [...prev, msg]
            })
            if (msg.recipient_id === user.id) {
              void markPrivateConversationRead(user.id, selectedPeerId).then(() => {
                void refreshUnreadPrivateCount()
              })
            }
            setTimeout(() => {
              bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
            }, 50)
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'private_messages' },
        (payload) => {
          const deletedId = (payload.old as { id?: string } | null)?.id
          if (deletedId) {
            setConversation((prev) => prev.filter((m) => m.id !== deletedId))
            setAllMessages((prev) => prev.filter((m) => m.id !== deletedId))
          }
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [refreshUnreadPrivateCount, selectedPeerId, user?.id])

  async function handleConfirmDelete() {
    if (!user || !messageToDelete) return
    try {
      setDeleting(true)
      setError(null)
      await deletePrivateMessage(user.id, messageToDelete.id)
      setConversation((prev) => prev.filter((m) => m.id !== messageToDelete.id))
      setAllMessages((prev) => prev.filter((m) => m.id !== messageToDelete.id))
      setMessageToDelete(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete message.')
    } finally {
      setDeleting(false)
    }
  }

  const memberProfileMap = useMemo(() => {
    const map = new Map<string, MemberDirectoryItem>()
    for (const m of allDirectory) {
      map.set(m.id, m)
    }
    return map
  }, [allDirectory])

  useEffect(() => {
    const profileChannel = supabase
      .channel('tc-profiles-chat-sync')
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        () => {
          void loadDirectoryAndInbox()
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(profileChannel)
    }
  }, [loadDirectoryAndInbox])

  const conversationSummaries = useMemo(() => {
    if (!user?.id) return new Map<string, { unread: number; lastMsg?: PrivateMessage }>()
    const map = new Map<string, { unread: number; lastMsg?: PrivateMessage }>()
    for (const msg of allMessages) {
      const peerId = msg.sender_id === user.id ? msg.recipient_id : msg.sender_id
      const current = map.get(peerId) ?? { unread: 0, lastMsg: undefined }
      if (!current.lastMsg || new Date(msg.created_at) > new Date(current.lastMsg.created_at)) {
        current.lastMsg = msg
      }
      if (msg.recipient_id === user.id && !msg.is_read) {
        current.unread += 1
      }
      map.set(peerId, current)
    }
    return map
  }, [allMessages, user?.id])

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().replace(/^@/, '').toLowerCase()
    const list = members.filter((m) => {
      if (!q) return true
      return (
        m.member_id.toLowerCase().includes(q) ||
        (m.full_name || '').toLowerCase().includes(q) ||
        (m.display_name || '').toLowerCase().includes(q)
      )
    })
    return list.sort((a, b) => {
      const sa = conversationSummaries.get(a.id)
      const sb = conversationSummaries.get(b.id)
      const ta = sa?.lastMsg ? new Date(sa.lastMsg.created_at).getTime() : 0
      const tb = sb?.lastMsg ? new Date(sb.lastMsg.created_at).getTime() : 0
      if (tb !== ta) return tb - ta
      return (a.full_name || a.member_id).localeCompare(b.full_name || b.member_id)
    })
  }, [conversationSummaries, members, searchTerm])

  const selectedPeer = useMemo(
    () => members.find((m) => m.id === selectedPeerId) ?? null,
    [members, selectedPeerId],
  )

  async function handleSend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.id || !selectedPeerId) return
    const trimmed = draft.trim()
    if (!trimmed) return

    try {
      setSending(true)
      setError(null)
      const created = await sendPrivateMessage(user.id, selectedPeerId, trimmed)
      setConversation((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]))
      setAllMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [created, ...prev]))
      setDraft('')
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 50)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send private message.')
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="p-3 rounded-2xl bg-cyan-500/10 border border-cyan-300/30 flex items-start gap-2.5 text-xs text-cyan-100">
        <ShieldAlert className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
        <p>
          Private 1-on-1 messages are protected by strict Row Level Security for conversation
          participants only. Note: Administrators have authorized audit access to private messages
          for moderation and compliance.
        </p>
      </div>

      {error && <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Members & Conversations List */}
        <Card padding="sm" className="lg:col-span-1 flex flex-col h-[560px]">
          <div className="relative mb-3">
            <Search className="w-4 h-4 text-cyan-200 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Find @TC001 or member name..."
              className="input-field pl-9 py-2 text-sm"
            />
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : filteredMembers.length === 0 ? (
              <p className="text-xs text-slate-300 text-center py-8">No matching members found.</p>
            ) : (
              filteredMembers.map((m) => {
                const summary = conversationSummaries.get(m.id)
                const unread = summary?.unread ?? 0
                const isSelected = selectedPeerId === m.id
                const name = m.full_name || m.display_name || m.member_id
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedPeerId(m.id)}
                    className={`w-full text-left p-2.5 rounded-2xl border transition-colors flex items-center gap-3 ${
                      isSelected
                        ? 'glass-active-lens border-white/40 text-white'
                        : 'bg-white/5 border-white/10 text-slate-100 hover:bg-white/15'
                    }`}
                  >
                    <Avatar
                      name={name}
                      src={m.resolved_avatar_url ?? undefined}
                      size="sm"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-semibold truncate">{name}</p>
                        {unread > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                            {unread}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-cyan-200 truncate">
                        @{m.member_id}
                        {summary?.lastMsg ? ` • ${summary.lastMsg.content}` : ''}
                      </p>
                    </div>
                  </button>
                )
              })
            )}
          </div>
        </Card>

        {/* Active 1-on-1 Thread */}
        <Card padding="none" className="lg:col-span-2 flex flex-col h-[560px] overflow-hidden">
          {!selectedPeer ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <EmptyState
                icon={<MessageCircle className="w-7 h-7" />}
                title="Select a Member for Private Chat"
                description="Choose a member from the left list or type @MemberID in Group Chat to start a private 1-on-1 conversation."
              />
            </div>
          ) : (
            <>
              <div className="px-5 py-3.5 border-b border-white/15 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar
                    name={selectedPeer.full_name || selectedPeer.member_id}
                    src={selectedPeer.resolved_avatar_url ?? undefined}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-bold text-white truncate">
                        {selectedPeer.full_name || selectedPeer.display_name || selectedPeer.member_id}
                      </h3>
                      <Badge variant="info">@{selectedPeer.member_id}</Badge>
                    </div>
                    <div className="mt-0.5">
                      <PresenceBadge
                        userId={selectedPeer.id}
                        isOnline={selectedPeer.is_online}
                        lastSeenAt={selectedPeer.last_seen_at}
                      />
                    </div>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-300 shrink-0">
                  <Lock className="w-3.5 h-3.5 text-cyan-300" />
                  1-on-1 Private
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
                {loadingThread ? (
                  <div className="space-y-3">
                    <Skeleton className="h-12 w-2/3" />
                    <Skeleton className="h-12 w-1/2 ml-auto" />
                  </div>
                ) : conversation.length === 0 ? (
                  <p className="text-xs text-slate-300 text-center py-12">
                    No messages yet. Say hello to @{selectedPeer.member_id}!
                  </p>
                ) : (
                  conversation.map((msg) => {
                    const isSelf = msg.sender_id === user?.id
                    const isRecipient = msg.recipient_id === user?.id
                    const canDelete = isSelf || isRecipient || isAdmin
                    const sender = memberProfileMap.get(msg.sender_id)
                    const senderName =
                      sender?.full_name?.trim() ||
                      sender?.display_name?.trim() ||
                      sender?.member_id ||
                      (isSelf ? 'You' : selectedPeer.full_name || selectedPeer.member_id)
                    const senderAvatar = isSelf
                      ? (allDirectory.find((d) => d.id === user?.id)?.resolved_avatar_url ?? undefined)
                      : (sender?.resolved_avatar_url ?? selectedPeer.resolved_avatar_url ?? undefined)
                    const senderMemberId = sender?.member_id || (isSelf ? undefined : selectedPeer.member_id)

                    return (
                      <div
                        key={msg.id}
                        className={`flex items-start gap-2.5 ${isSelf ? 'flex-row-reverse' : 'flex-row'}`}
                      >
                        <Avatar
                          name={senderName}
                          src={senderAvatar}
                          size="sm"
                        />
                        <div
                          className={`max-w-[78%] flex flex-col ${
                            isSelf ? 'items-end text-right' : 'items-start text-left'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1 px-1 text-[11px] text-slate-300">
                            <span className="font-semibold text-white">{senderName}</span>
                            {senderMemberId && (
                              <span className="text-[10px] text-cyan-200 font-mono">
                                @{senderMemberId}
                              </span>
                            )}
                          </div>
                          <div className={`flex items-start gap-1.5 ${isSelf ? 'flex-row-reverse' : 'flex-row'}`}>
                            <div
                              className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed border ${
                                isSelf
                                  ? 'bg-gradient-to-br from-violet-600/80 to-indigo-600/80 border-white/25 text-white'
                                  : 'bg-white/10 border-white/20 text-slate-100'
                              }`}
                            >
                              <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                            </div>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => setMessageToDelete(msg)}
                                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-full text-slate-300 hover:text-rose-200 hover:bg-rose-500/25 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                                title={
                                  isSelf
                                    ? 'Delete my message'
                                    : isAdmin
                                    ? 'Delete message (Admin)'
                                    : 'Delete message'
                                }
                                aria-label="Delete message"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <span className="text-[10px] text-slate-400 mt-1 px-1">
                            {new Date(msg.created_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                            {isSelf && msg.is_read ? ' • Read' : ''}
                          </span>
                        </div>
                      </div>
                    )
                  })
                )}
                <div ref={bottomRef} />
              </div>

              <form
                onSubmit={handleSend}
                className="p-3 sm:p-4 border-t border-white/15 flex items-center gap-2.5"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`Message @${selectedPeer.member_id}...`}
                  maxLength={2000}
                  className="input-field flex-1"
                  disabled={sending}
                />
                <Button type="submit" disabled={sending || !draft.trim()}>
                  <Send className="w-4 h-4 sm:mr-1.5" />
                  <span className="hidden sm:inline">{sending ? 'Sending...' : 'Send'}</span>
                </Button>
              </form>
              <ConfirmDialog
                isOpen={Boolean(messageToDelete)}
                onClose={() => setMessageToDelete(null)}
                onConfirm={handleConfirmDelete}
                title="Delete Private Message"
                recordLabel={
                  messageToDelete
                    ? `"${messageToDelete.content.slice(0, 60)}"`
                    : ''
                }
                description="This will permanently delete this message for both participants."
                loading={deleting}
              />
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
