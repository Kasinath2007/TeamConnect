import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  CheckCheck,
  Clock,
  Filter,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  User,
  Users,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  PresenceBadge,
  Skeleton,
  ToastBanner,
} from '../components/ui'
import {
  adminFetchPrivateConversationsSummary,
  adminFetchPrivateMessages,
  fetchMemberDirectory,
} from '../services/teamconnect'
import type {
  MemberDirectoryItem,
  PrivateConversationSummary,
  PrivateMessageAuditItem,
} from '../types/database'

export default function AdminPrivateAudit() {
  const [conversations, setConversations] = useState<PrivateConversationSummary[]>([])
  const [selectedPair, setSelectedPair] = useState<PrivateConversationSummary | null>(null)
  const [messages, setMessages] = useState<PrivateMessageAuditItem[]>([])
  const [members, setMembers] = useState<MemberDirectoryItem[]>([])

  const [loadingSummary, setLoadingSummary] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Filter states
  const [senderQuery, setSenderQuery] = useState('')
  const [recipientQuery, setRecipientQuery] = useState('')
  const [contentQuery, setContentQuery] = useState('')
  const [sortBy, setSortBy] = useState<'latest' | 'messages' | 'unread'>('latest')

  const loadSummary = useCallback(async () => {
    try {
      setLoadingSummary(true)
      setError(null)
      const data = await adminFetchPrivateConversationsSummary()
      setConversations(data)
      if (data.length > 0 && !selectedPair) {
        setSelectedPair(data[0])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load conversation audit summary.')
    } finally {
      setLoadingSummary(false)
    }
  }, [selectedPair])

  const loadMessagesForPair = useCallback(
    async (pair: PrivateConversationSummary | null) => {
      if (!pair) {
        setMessages([])
        return
      }
      try {
        setLoadingMessages(true)
        setError(null)
        const msgs = await adminFetchPrivateMessages({
          memberId: pair.participant_a_member_id,
          otherMemberId: pair.participant_b_member_id,
          limit: 300,
        })
        setMessages(msgs)
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load conversation messages.')
      } finally {
        setLoadingMessages(false)
      }
    },
    [],
  )

  useEffect(() => {
    void loadSummary()
    fetchMemberDirectory({ includeAllStatuses: true })
      .then(setMembers)
      .catch(() => {})
  }, [loadSummary])

  useEffect(() => {
    if (selectedPair) {
      void loadMessagesForPair(selectedPair)
    }
  }, [loadMessagesForPair, selectedPair])

  const filteredConversations = useMemo(() => {
    return conversations
      .filter((c) => {
        const s = senderQuery.trim().toLowerCase()
        const r = recipientQuery.trim().toLowerCase()

        const matchSender =
          !s ||
          c.participant_a_member_id.toLowerCase().includes(s) ||
          c.participant_a_name.toLowerCase().includes(s) ||
          c.participant_b_member_id.toLowerCase().includes(s) ||
          c.participant_b_name.toLowerCase().includes(s)

        const matchRecipient =
          !r ||
          c.participant_a_member_id.toLowerCase().includes(r) ||
          c.participant_a_name.toLowerCase().includes(r) ||
          c.participant_b_member_id.toLowerCase().includes(r) ||
          c.participant_b_name.toLowerCase().includes(r)

        return matchSender && matchRecipient
      })
      .sort((a, b) => {
        if (sortBy === 'messages') return Number(b.total_messages) - Number(a.total_messages)
        if (sortBy === 'unread') return Number(b.unread_messages) - Number(a.unread_messages)
        return new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
      })
  }, [conversations, recipientQuery, senderQuery, sortBy])

  const filteredMessages = useMemo(() => {
    const q = contentQuery.trim().toLowerCase()
    if (!q) return messages
    return messages.filter(
      (m) =>
        m.content.toLowerCase().includes(q) ||
        m.sender_member_id.toLowerCase().includes(q) ||
        m.sender_name.toLowerCase().includes(q) ||
        m.recipient_member_id.toLowerCase().includes(q) ||
        m.recipient_name.toLowerCase().includes(q),
    )
  }, [contentQuery, messages])

  const totalAllMessages = useMemo(
    () => conversations.reduce((acc, c) => acc + Number(c.total_messages), 0),
    [conversations],
  )
  const totalUnreadAll = useMemo(
    () => conversations.reduce((acc, c) => acc + Number(c.unread_messages), 0),
    [conversations],
  )

  const memberLookup = useMemo(() => {
    const map = new Map<string, MemberDirectoryItem>()
    for (const m of members) {
      map.set(m.id, m)
      map.set(m.member_id.toUpperCase(), m)
    }
    return map
  }, [members])

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="section-title">Private Message Audit</h1>
          <p className="section-subtitle mt-1">
            Authorized administrator oversight of one-to-one conversations. Every audit view is recorded in Activity History.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<RefreshCw className="w-4 h-4" />}
          onClick={() => {
            void loadSummary()
            if (selectedPair) void loadMessagesForPair(selectedPair)
          }}
          disabled={loadingSummary || loadingMessages}
        >
          {loadingSummary ? 'Refreshing...' : 'Refresh Audit'}
        </Button>
      </div>

      <div className="rounded-2xl border border-amber-300/35 bg-amber-500/15 p-4 flex items-start gap-3 text-xs text-amber-100">
        <ShieldAlert className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-white">Compliance & Authorized Access Disclosure</p>
          <p className="text-amber-100/90 leading-relaxed">
            Team Connect enforces strict Row Level Security so members can only read conversations in which they participate.
            Administrative review is granted exclusively to approved workspace administrators. All queries are audited and logged with caller identity, timestamp, and query parameters.
          </p>
        </div>
      </div>

      {error && <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />}

      {/* Top Stat Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-sky-500/20 text-sky-200">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-300">Active Conversations</p>
            <p className="text-xl font-bold text-white tabular-nums">{conversations.length}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-indigo-500/20 text-indigo-200">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-300">Total Private Messages</p>
            <p className="text-xl font-bold text-white tabular-nums">{totalAllMessages}</p>
          </div>
        </Card>
        <Card className="p-4 flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-amber-500/20 text-amber-200">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-300">Pending / Unread</p>
            <p className="text-xl font-bold text-white tabular-nums">{totalUnreadAll}</p>
          </div>
        </Card>
      </div>

      {/* Main Two-Column Audit Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Conversations list */}
        <Card className="lg:col-span-5 space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white uppercase tracking-wider">
                Conversations ({filteredConversations.length})
              </h2>
              <div className="inline-flex items-center gap-1.5 text-xs text-slate-300">
                <Filter className="w-3.5 h-3.5" />
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                  className="bg-transparent border-0 text-cyan-200 text-xs font-semibold focus:outline-none cursor-pointer"
                >
                  <option value="latest" className="bg-[#0b1026] text-white">
                    Latest Activity
                  </option>
                  <option value="messages" className="bg-[#0b1026] text-white">
                    Most Messages
                  </option>
                  <option value="unread" className="bg-[#0b1026] text-white">
                    Unread Count
                  </option>
                </select>
              </div>
            </div>

            {/* Search inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={senderQuery}
                  onChange={(e) => setSenderQuery(e.target.value)}
                  placeholder="Filter Member ID..."
                  className="input-field pl-8 py-1.5 text-xs"
                />
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={recipientQuery}
                  onChange={(e) => setRecipientQuery(e.target.value)}
                  placeholder="Partner ID..."
                  className="input-field pl-8 py-1.5 text-xs"
                />
              </div>
            </div>
          </div>

          {loadingSummary ? (
            <div className="space-y-2.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full rounded-2xl" />
              ))}
            </div>
          ) : filteredConversations.length === 0 ? (
            <EmptyState
              icon={<Lock className="w-6 h-6" />}
              title="No conversations found"
              description="No one-to-one private conversations match your search filter."
            />
          ) : (
            <div className="divide-y divide-white/10 max-h-[580px] overflow-y-auto pr-1 space-y-1">
              {filteredConversations.map((conv) => {
                const isSelected =
                  selectedPair?.participant_a_id === conv.participant_a_id &&
                  selectedPair?.participant_b_id === conv.participant_b_id

                const p1 = memberLookup.get(conv.participant_a_id)
                const p2 = memberLookup.get(conv.participant_b_id)

                return (
                  <button
                    key={`${conv.participant_a_id}-${conv.participant_b_id}`}
                    type="button"
                    onClick={() => setSelectedPair(conv)}
                    className={`w-full text-left p-3 rounded-2xl transition-all border ${
                      isSelected
                        ? 'bg-sky-500/20 border-sky-300/40 shadow-md'
                        : 'bg-white/5 hover:bg-white/10 border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="flex -space-x-2 shrink-0">
                          <Avatar
                            src={p1?.resolved_avatar_url ?? undefined}
                            name={conv.participant_a_name}
                            size="sm"
                          />
                          <Avatar
                            src={p2?.resolved_avatar_url ?? undefined}
                            name={conv.participant_b_name}
                            size="sm"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-white truncate">
                            <span className="truncate">{conv.participant_a_name}</span>
                            <span className="text-slate-400 font-normal">and</span>
                            <span className="truncate">{conv.participant_b_name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[11px] text-sky-200 font-mono mt-0.5">
                            <span>@{conv.participant_a_member_id}</span>
                            <span>↔</span>
                            <span>@{conv.participant_b_member_id}</span>
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[10px] text-slate-300 tabular-nums">
                          {new Date(conv.last_message_at).toLocaleDateString([], {
                            month: 'short',
                            day: 'numeric',
                          })}
                        </span>
                        {Number(conv.unread_messages) > 0 && (
                          <span className="block mt-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-white tabular-nums">
                            {conv.unread_messages} unread
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="mt-2 text-xs text-slate-200 line-clamp-1 italic">
                      "{conv.last_message_content}"
                    </p>

                    <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
                      <span className="tabular-nums">{conv.total_messages} messages</span>
                      <div className="flex items-center gap-2">
                        <PresenceBadge
                          userId={p1?.id}
                          isOnline={p1?.is_online}
                          lastSeenAt={p1?.last_seen_at}
                          compact
                        />
                        <PresenceBadge
                          userId={p2?.id}
                          isOnline={p2?.is_online}
                          lastSeenAt={p2?.last_seen_at}
                          compact
                        />
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </Card>

        {/* Right: Message history thread */}
        <Card className="lg:col-span-7 space-y-4">
          {selectedPair ? (
            <>
              <div className="pb-3 border-b border-white/15 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-bold text-white">Conversation History</h2>
                    <Badge variant="info">
                      {selectedPair.participant_a_member_id} ↔ {selectedPair.participant_b_member_id}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {selectedPair.participant_a_name} and {selectedPair.participant_b_name} •{' '}
                    {messages.length} message{messages.length === 1 ? '' : 's'} recorded
                  </p>
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={contentQuery}
                    onChange={(e) => setContentQuery(e.target.value)}
                    placeholder="Search thread..."
                    className="input-field pl-8 py-1.5 text-xs w-full"
                  />
                </div>
              </div>

              {loadingMessages ? (
                <div className="space-y-3 py-6">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-20 w-full rounded-2xl" />
                  ))}
                </div>
              ) : filteredMessages.length === 0 ? (
                <EmptyState
                  icon={<MessageSquare className="w-6 h-6" />}
                  title="No messages found"
                  description="No messages match the current keyword search filter."
                />
              ) : (
                <div className="max-h-[560px] overflow-y-auto space-y-3 pr-1">
                  {filteredMessages.map((msg) => {
                    const isSenderA =
                      msg.sender_member_id.toUpperCase() ===
                      selectedPair.participant_a_member_id.toUpperCase()
                    const senderProfile = memberLookup.get(msg.sender_id)

                    return (
                      <div
                        key={msg.id}
                        className={`p-3.5 rounded-2xl border transition-all ${
                          isSenderA
                            ? 'bg-white/8 border-white/15'
                            : 'bg-sky-500/10 border-sky-300/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
                          <div className="flex items-center gap-2 min-w-0">
                            <Avatar
                              src={senderProfile?.resolved_avatar_url ?? undefined}
                              name={msg.sender_name}
                              size="sm"
                            />
                            <div className="truncate">
                              <span className="font-semibold text-white">{msg.sender_name}</span>
                              <span className="text-sky-200 font-mono ml-1.5">
                                @{msg.sender_member_id}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 text-[11px] text-slate-300 shrink-0 tabular-nums">
                            {msg.is_read ? (
                              <span className="inline-flex items-center gap-1 text-emerald-300">
                                <CheckCheck className="w-3.5 h-3.5" />
                                Read
                              </span>
                            ) : (
                              <span className="text-amber-200">Unread</span>
                            )}
                            <span>•</span>
                            <span>
                              {new Date(msg.created_at).toLocaleString([], {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                        </div>

                        <p className="text-sm text-slate-100 whitespace-pre-wrap break-words leading-relaxed pl-8">
                          {msg.content}
                        </p>
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          ) : (
            <EmptyState
              icon={<User className="w-8 h-8" />}
              title="Select a conversation"
              description="Choose a conversation pair from the left column to inspect its complete private messaging thread."
            />
          )}
        </Card>
      </div>
    </div>
  )
}
