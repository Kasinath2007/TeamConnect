import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ExternalLink, Lock, RefreshCw, ShieldAlert } from 'lucide-react'
import { Badge, Button, Card, EmptyState, Skeleton, ToastBanner } from '../ui'
import { adminFetchPrivateMessages, fetchMemberDirectory } from '../../services/teamconnect'
import type { MemberDirectoryItem, PrivateMessageAuditItem } from '../../types/database'

export default function PrivateMessagesAuditSection() {
  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [memberId, setMemberId] = useState('')
  const [otherMemberId, setOtherMemberId] = useState('')
  const [messages, setMessages] = useState<PrivateMessageAuditItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadAuditMessages = useCallback(async (m1: string, m2: string) => {
    try {
      setLoading(true)
      setError(null)
      const data = await adminFetchPrivateMessages({
        memberId: m1 || undefined,
        otherMemberId: m2 || undefined,
        limit: 150,
      })
      setMessages(data)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load private messages audit log.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchMemberDirectory({ includeAllStatuses: true })
      .then(setMembers)
      .catch(() => {})
    void loadAuditMessages('', '')
  }, [loadAuditMessages])

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-amber-300/35 bg-amber-500/15 px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-amber-100">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-white">Authorized Administrator Private Message Audit</p>
            <p className="mt-0.5 text-amber-100/90">
              Private one-to-one messages are protected by strict participant-only Row Level Security.
              Every administrative audit query is logged in Activity History for accountability.
            </p>
          </div>
        </div>
        <Link
          to="/admin/private-audit"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/25 hover:bg-amber-500/35 border border-amber-300/50 text-white font-medium text-xs shrink-0 self-start sm:self-auto transition-colors"
        >
          <span>Open Full Audit Page</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>

      {error && <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />}

      <Card className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-end gap-3">
          <div className="flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Participant A
            </label>
            <select
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className="input-field py-2 text-sm"
            >
              <option value="">All Members</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} (@{m.member_id})
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1">
              Participant B (Optional Pair Filter)
            </label>
            <select
              value={otherMemberId}
              onChange={(e) => setOtherMemberId(e.target.value)}
              className="input-field py-2 text-sm"
              disabled={!memberId}
            >
              <option value="">Any Conversation Partner</option>
              {members
                .filter((m) => m.id !== memberId)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name} (@{m.member_id})
                  </option>
                ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              icon={<RefreshCw className="w-4 h-4" />}
              onClick={() => void loadAuditMessages(memberId, otherMemberId)}
              disabled={loading}
            >
              {loading ? 'Loading...' : 'Apply Filter'}
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded-xl" />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <EmptyState
            icon={<Lock className="w-6 h-6" />}
            title="No private messages found"
            description="No private conversations match the selected participant filter."
          />
        ) : (
          <div className="divide-y divide-white/10 max-h-[540px] overflow-y-auto pr-1">
            {messages.map((msg) => (
              <div key={msg.id} className="py-3 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-white">{msg.sender_name}</span>
                    <Badge variant="info">@{msg.sender_member_id}</Badge>
                    <span className="text-slate-400">to</span>
                    <span className="font-semibold text-white">{msg.recipient_name}</span>
                    <Badge variant="default">@{msg.recipient_member_id}</Badge>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300 tabular-nums">
                    <span>{msg.is_read ? 'Read' : 'Unread'}</span>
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
                <p className="text-sm text-slate-100 whitespace-pre-wrap break-words rounded-xl bg-white/5 border border-white/10 px-3 py-2">
                  {msg.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  )
}
