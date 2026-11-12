import { useCallback, useEffect, useState } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  History,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react'
import { Avatar, Badge, Button, Card } from '../ui'
import CleanupStatusBanner from './CleanupStatusBanner'
import {
  HistoryDeletionToolbar,
  ProtectedDeletionAuditList,
} from './HistoryDeletionPanel'
import { fetchAuditCleanupJob, fetchLoginHistory } from '../../services/teamconnect'
import type { AuditCleanupJob, LoginHistoryEntry, LoginMethod } from '../../types/database'

const PAGE_SIZE = 12

const methodLabel: Record<LoginMethod, string> = {
  member_id: 'Member ID',
  admin_email: 'Admin Email',
}

function formatDatePart(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function formatExactTimePart(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

export default function LoginHistorySection() {
  const [records, setRecords] = useState<LoginHistoryEntry[]>([])
  const [latestLogin, setLatestLogin] = useState<LoginHistoryEntry | null>(null)
  const [cleanupJob, setCleanupJob] = useState<AuditCleanupJob | null>(null)
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'member'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [auditRefreshSignal, setAuditRefreshSignal] = useState(0)

  const pageIds = records.map((r) => r.id)
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id))

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const toggleSelectPage = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)))
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])))
    }
  }

  const loadHistory = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [res, jobMeta] = await Promise.all([
        fetchLoginHistory({
          search,
          role: roleFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          page,
          pageSize: PAGE_SIZE,
        }),
        fetchAuditCleanupJob('login_history_cleanup').catch(() => null),
      ])
      setRecords(res.records)
      setTotalCount(res.totalCount)
      setLatestLogin(res.latestLogin)
      if (jobMeta) setCleanupJob(jobMeta)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load login history.')
    } finally {
      setLoading(false)
    }
  }, [fromDate, page, roleFilter, search, toDate])

  useEffect(() => {
    void loadHistory()
  }, [loadHistory])

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  function resetFilters() {
    setSearch('')
    setRoleFilter('all')
    setFromDate('')
    setToDate('')
    setPage(1)
  }

  return (
    <div className="space-y-5">
      {/* Latest Verified Login Highlight */}
      <Card variant="iridescent">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            {latestLogin ? (
              <Avatar
                name={latestLogin.full_name}
                src={latestLogin.resolved_avatar_url ?? undefined}
                size="lg"
                glow
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                <History className="w-5 h-5 text-cyan-200" />
              </div>
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold uppercase tracking-wider text-cyan-200">
                  Latest Recorded Login
                </span>
                {latestLogin && (
                  <>
                    <Badge variant={latestLogin.account_role === 'admin' ? 'info' : 'success'}>
                      <span className="capitalize">{latestLogin.account_role}</span>
                    </Badge>
                    <Badge variant="success">Success</Badge>
                  </>
                )}
              </div>
              {latestLogin ? (
                <>
                  <p className="text-base font-bold text-white truncate">
                    {latestLogin.full_name}{' '}
                    {latestLogin.member_id && (
                      <span className="text-sm font-medium text-cyan-200">
                        ({latestLogin.member_id})
                      </span>
                    )}
                  </p>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-200">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-cyan-200" />
                      {formatDatePart(latestLogin.logged_in_at)}
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-violet-200" />
                      {formatExactTimePart(latestLogin.logged_in_at)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-cyan-200" />
                      {methodLabel[latestLogin.login_method] ?? latestLogin.login_method}
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-sm text-slate-200">
                  No verified login events recorded yet. Subsequent member and admin sign-ins will appear here automatically.
                </p>
              )}
            </div>
          </div>

          <Button
            size="sm"
            variant="secondary"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => void loadHistory()}
          >
            Refresh
          </Button>
        </div>
      </Card>

      {/* Filter Bar */}
      <CleanupStatusBanner
        job={cleanupJob}
        fallbackMessage="Automatic cleanup: Every 7 days. Records older than 7 days are deleted."
      />
      <Card padding="sm">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
          <div className="xl:col-span-4">
            <label htmlFor="loginHistorySearch" className="block text-xs font-medium text-slate-200 mb-1">
              Search Name or Member ID
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-cyan-200 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="loginHistorySearch"
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Search full name or TC001..."
                className="input-field pl-10"
              />
            </div>
          </div>

          <div className="xl:col-span-2">
            <label htmlFor="loginHistoryRole" className="block text-xs font-medium text-slate-200 mb-1">
              Account Role
            </label>
            <select
              id="loginHistoryRole"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as 'all' | 'admin' | 'member')
                setPage(1)
              }}
              className="input-field"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admin</option>
              <option value="member">Member</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label htmlFor="loginHistoryFrom" className="block text-xs font-medium text-slate-200 mb-1">
              From Date
            </label>
            <input
              id="loginHistoryFrom"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value)
                setPage(1)
              }}
              className="input-field"
            />
          </div>

          <div className="xl:col-span-2">
            <label htmlFor="loginHistoryTo" className="block text-xs font-medium text-slate-200 mb-1">
              To Date
            </label>
            <input
              id="loginHistoryTo"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value)
                setPage(1)
              }}
              className="input-field"
            />
          </div>

          <div className="xl:col-span-2 flex gap-2">
            {(search || roleFilter !== 'all' || fromDate || toDate) && (
              <Button variant="ghost" size="sm" className="w-full" onClick={resetFilters}>
                Clear Filters
              </Button>
            )}
          </div>
        </div>
      </Card>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-500/20 border border-rose-300/40 text-sm text-rose-100">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-sm text-emerald-100 flex items-center justify-between gap-2">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs text-emerald-200 hover:text-white underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <HistoryDeletionToolbar
        historyCategory="login_history"
        selectedIds={selectedIds}
        totalCount={totalCount}
        onClearSelection={() => setSelectedIds([])}
        onDeleted={(msg) => {
          setNotice(msg)
          setError(null)
          setAuditRefreshSignal((s) => s + 1)
          setPage(1)
          void loadHistory()
        }}
        onError={(msg) => setError(msg)}
      />

      <ProtectedDeletionAuditList
        historyCategory="login_history"
        refreshSignal={auditRefreshSignal}
      />

      {/* Desktop Table */}
      <div className="hidden lg:block glass-table-wrap overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/15 bg-white/[0.06] text-left text-xs font-semibold text-cyan-200 uppercase tracking-wider">
                <th className="py-3.5 pl-4 pr-2 w-10">
                  <input
                    type="checkbox"
                    aria-label="Select all login records on this page"
                    checked={allPageSelected}
                    disabled={records.length === 0 || loading}
                    onChange={toggleSelectPage}
                    className="rounded border-white/40 bg-slate-900/70 text-cyan-400 focus:ring-cyan-400"
                  />
                </th>
                <th className="py-3.5 px-4">User</th>
                <th className="py-3.5 px-4">Member ID</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Login Date</th>
                <th className="py-3.5 px-4">Exact Time</th>
                <th className="py-3.5 px-4">Method</th>
                <th className="py-3.5 px-5 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/12">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-200">
                    Loading login history...
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-200">
                    No login records match your current filters.
                  </td>
                </tr>
              ) : (
                records.map((entry) => {
                  const checked = selectedIds.includes(entry.id)
                  return (
                  <tr
                    key={entry.id}
                    className={`transition-colors ${checked ? 'bg-cyan-500/10' : 'hover:bg-white/[0.06]'}`}
                  >
                    <td className="py-3.5 pl-4 pr-2">
                      <input
                        type="checkbox"
                        aria-label={`Select login record for ${entry.full_name}`}
                        checked={checked}
                        onChange={() => toggleRow(entry.id)}
                        className="rounded border-white/40 bg-slate-900/70 text-cyan-400 focus:ring-cyan-400"
                      />
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <Avatar
                          name={entry.full_name}
                          src={entry.resolved_avatar_url ?? undefined}
                          size="sm"
                        />
                        <span className="font-semibold text-white">{entry.full_name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge variant="info">{entry.member_id || '—'}</Badge>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <Badge variant={entry.account_role === 'admin' ? 'warning' : 'default'}>
                        <span className="capitalize inline-flex items-center gap-1">
                          {entry.account_role === 'admin' && <ShieldCheck className="w-3 h-3" />}
                          {entry.account_role}
                        </span>
                      </Badge>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-100">
                      {formatDatePart(entry.logged_in_at)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-cyan-100 tabular-nums">
                      {formatExactTimePart(entry.logged_in_at)}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-slate-200">
                      {methodLabel[entry.login_method] ?? entry.login_method}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <Badge variant="success">Success</Badge>
                    </td>
                  </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile / Tablet Cards */}
      <div className="lg:hidden space-y-3">
        {loading ? (
          <Card padding="md" className="text-center text-sm text-slate-200">
            Loading login history...
          </Card>
        ) : records.length === 0 ? (
          <Card padding="md" className="text-center text-sm text-slate-200">
            No login records match your current filters.
          </Card>
        ) : (
          records.map((entry) => (
            <Card key={entry.id} padding="sm" className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <input
                    type="checkbox"
                    aria-label={`Select login record for ${entry.full_name}`}
                    checked={selectedIds.includes(entry.id)}
                    onChange={() => toggleRow(entry.id)}
                    className="rounded border-white/40 bg-slate-900/70 text-cyan-400 focus:ring-cyan-400 shrink-0"
                  />
                  <Avatar
                    name={entry.full_name}
                    src={entry.resolved_avatar_url ?? undefined}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{entry.full_name}</p>
                    <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                      <Badge variant="info">{entry.member_id || '—'}</Badge>
                      <Badge variant={entry.account_role === 'admin' ? 'warning' : 'default'}>
                        <span className="capitalize">{entry.account_role}</span>
                      </Badge>
                    </div>
                  </div>
                </div>
                <Badge variant="success">Success</Badge>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/12 text-xs text-slate-200">
                <span>
                  {formatDatePart(entry.logged_in_at)} •{' '}
                  <span className="text-cyan-100 tabular-nums">
                    {formatExactTimePart(entry.logged_in_at)}
                  </span>
                </span>
                <span>{methodLabel[entry.login_method] ?? entry.login_method}</span>
              </div>
            </Card>
          ))
        )}
      </div>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
        <p className="tabular-nums">
          Showing {records.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
          {(page - 1) * PAGE_SIZE + records.length} of {totalCount} login event(s)
        </p>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={page <= 1 || loading}
            icon={<ChevronLeft className="w-3.5 h-3.5" />}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <span className="px-2 tabular-nums font-medium text-white">
            Page {page} of {totalPages}
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={page >= totalPages || loading}
            icon={<ChevronRight className="w-3.5 h-3.5" />}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  )
}
