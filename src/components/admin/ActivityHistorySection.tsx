import { useCallback, useEffect, useState } from 'react'
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock,
  RefreshCw,
  Search,
} from 'lucide-react'
import { Avatar, Badge, Button, Card } from '../ui'
import CleanupStatusBanner from './CleanupStatusBanner'
import {
  HistoryDeletionToolbar,
  ProtectedDeletionAuditList,
} from './HistoryDeletionPanel'
import { fetchActivityHistory, fetchAuditCleanupJob } from '../../services/teamconnect'
import type { ActivityLogEntry, AuditCleanupJob } from '../../types/database'

const PAGE_SIZE = 15

const categoryLabel: Record<string, string> = {
  member: 'Members',
  profile: 'Profile',
  team: 'Teams',
  project: 'Projects',
  role: 'Roles',
  branding: 'Branding',
  security: 'Security',
  chat: 'Chat Moderation',
  system: 'System',
}

const categoryVariant: Record<string, 'info' | 'success' | 'warning' | 'danger' | 'default'> = {
  member: 'info',
  profile: 'success',
  team: 'info',
  project: 'warning',
  role: 'default',
  branding: 'info',
  security: 'danger',
  chat: 'warning',
  system: 'default',
}

function formatDateTime(iso: string): { date: string; time: string } {
  const d = new Date(iso)
  return {
    date: d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }),
    time: d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
  }
}

export default function ActivityHistorySection() {
  const [records, setRecords] = useState<ActivityLogEntry[]>([])
  const [cleanupJob, setCleanupJob] = useState<AuditCleanupJob | null>(null)
  const [totalCount, setTotalCount] = useState(0)
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [roleFilter, setRoleFilter] = useState<'all' | 'admin' | 'member' | 'system'>('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [auditRefreshSignal, setAuditRefreshSignal] = useState(0)

  const pageIds = records.map((r) => String(r.id))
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

  const loadActivities = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [res, jobMeta] = await Promise.all([
        fetchActivityHistory({
          search,
          category: categoryFilter,
          role: roleFilter,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          page,
          pageSize: PAGE_SIZE,
        }),
        fetchAuditCleanupJob('activity_history_cleanup').catch(() => null),
      ])
      setRecords(res.records)
      setTotalCount(res.totalCount)
      if (jobMeta) setCleanupJob(jobMeta)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load activity history.')
    } finally {
      setLoading(false)
    }
  }, [categoryFilter, fromDate, page, roleFilter, search, toDate])

  useEffect(() => {
    void loadActivities()
  }, [loadActivities])

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE))

  function resetFilters() {
    setSearch('')
    setCategoryFilter('all')
    setRoleFilter('all')
    setFromDate('')
    setToDate('')
    setPage(1)
  }

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <Card variant="iridescent">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-400/80 to-cyan-400/75 border border-white/40 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Workspace Activity Timeline</h2>
              <p className="text-xs sm:text-sm text-slate-200 mt-0.5">
                Immutable audit trail of account changes, team assignments, projects, branding, and moderation actions.
              </p>
            </div>
          </div>

          <Button
            size="sm"
            variant="secondary"
            icon={<RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />}
            onClick={() => void loadActivities()}
          >
            Refresh
          </Button>
        </div>
      </Card>

      {/* Filters */}
      <CleanupStatusBanner
        job={cleanupJob}
        fallbackMessage="Automatic cleanup: Every 10 days. Records older than 10 days are deleted."
      />
      <Card padding="sm">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-3 items-end">
          <div className="xl:col-span-4">
            <label htmlFor="activitySearch" className="block text-xs font-medium text-slate-200 mb-1">
              Search Action, User, Member ID or Target
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-cyan-200 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                id="activitySearch"
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                placeholder="Search changes, TC001, team..."
                className="input-field pl-10"
              />
            </div>
          </div>

          <div className="xl:col-span-2">
            <label htmlFor="activityCategory" className="block text-xs font-medium text-slate-200 mb-1">
              Category
            </label>
            <select
              id="activityCategory"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value)
                setPage(1)
              }}
              className="input-field"
            >
              <option value="all">All Categories</option>
              <option value="member">Members</option>
              <option value="profile">Profile</option>
              <option value="team">Teams</option>
              <option value="project">Projects</option>
              <option value="role">Roles</option>
              <option value="branding">Branding &amp; Login</option>
              <option value="security">Security &amp; Status</option>
              <option value="chat">Chat Moderation</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label htmlFor="activityRole" className="block text-xs font-medium text-slate-200 mb-1">
              Actor Role
            </label>
            <select
              id="activityRole"
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value as 'all' | 'admin' | 'member' | 'system')
                setPage(1)
              }}
              className="input-field"
            >
              <option value="all">All Roles</option>
              <option value="admin">Admin</option>
              <option value="member">Member</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="xl:col-span-2">
            <label htmlFor="activityFrom" className="block text-xs font-medium text-slate-200 mb-1">
              From Date
            </label>
            <input
              id="activityFrom"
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
            <label htmlFor="activityTo" className="block text-xs font-medium text-slate-200 mb-1">
              To Date
            </label>
            <input
              id="activityTo"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value)
                setPage(1)
              }}
              className="input-field"
            />
          </div>
        </div>

        {(search || categoryFilter !== 'all' || roleFilter !== 'all' || fromDate || toDate) && (
          <div className="mt-3 flex justify-end">
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              Clear Filters
            </Button>
          </div>
        )}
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
        historyCategory="activity_logs"
        selectedIds={selectedIds}
        totalCount={totalCount}
        onClearSelection={() => setSelectedIds([])}
        onDeleted={(msg) => {
          setNotice(msg)
          setError(null)
          setAuditRefreshSignal((s) => s + 1)
          setPage(1)
          void loadActivities()
        }}
        onError={(msg) => setError(msg)}
      />

      <ProtectedDeletionAuditList
        historyCategory="activity_logs"
        refreshSignal={auditRefreshSignal}
      />

      {/* Timeline List */}
      <Card>
        {records.length > 0 && !loading && (
          <div className="mb-3 pb-2.5 border-b border-white/12 flex items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={allPageSelected}
                onChange={toggleSelectPage}
                className="rounded border-white/40 bg-slate-900/70 text-cyan-400 focus:ring-cyan-400"
              />
              <span>Select all {records.length} event(s) on this page</span>
            </label>
          </div>
        )}
        {loading ? (
          <p className="py-10 text-center text-sm text-slate-200">Loading activity history...</p>
        ) : records.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-200">
            No activity records match your current filters.
          </p>
        ) : (
          <div className="relative pl-6 sm:pl-8 space-y-4">
            <div
              aria-hidden="true"
              className="absolute left-2.5 sm:left-3.5 top-2 bottom-2 w-0.5 rounded-full bg-gradient-to-b from-violet-400/70 via-cyan-300/50 to-indigo-400/20"
            />

            {records.map((entry) => {
              const cat = entry.category || 'system'
              const summary =
                typeof entry.details?.summary === 'string' && entry.details.summary
                  ? entry.details.summary
                  : entry.action
              const { date, time } = formatDateTime(entry.created_at)
              const actorDisplay = entry.actor_name || entry.actor_member_id || 'System'
              const isSuccess = entry.status !== 'failure'

              return (
                <div key={entry.id} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-[22px] sm:-left-[26px] top-4 w-3 h-3 rounded-full bg-gradient-to-br from-cyan-300 to-violet-500 border-2 border-[#0b112e] shadow-[0_0_10px_rgba(34,211,238,0.65)]"
                  />

                  <div
                    className={`glass-subcard p-4 space-y-2.5 transition-colors ${
                      selectedIds.includes(String(entry.id))
                        ? 'ring-1 ring-cyan-300/50 bg-cyan-500/[0.08]'
                        : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <input
                          type="checkbox"
                          aria-label={`Select activity event ${entry.action}`}
                          checked={selectedIds.includes(String(entry.id))}
                          onChange={() => toggleRow(String(entry.id))}
                          className="mt-1.5 rounded border-white/40 bg-slate-900/70 text-cyan-400 focus:ring-cyan-400 shrink-0"
                        />
                        <Avatar
                          name={actorDisplay}
                          src={entry.resolved_avatar_url ?? undefined}
                          size="md"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-white text-sm">{actorDisplay}</span>
                            {entry.actor_member_id && (
                              <Badge variant="info">{entry.actor_member_id}</Badge>
                            )}
                            <Badge variant={entry.actor_role === 'admin' ? 'warning' : 'default'}>
                              <span className="capitalize">{entry.actor_role || 'system'}</span>
                            </Badge>
                            <Badge variant={categoryVariant[cat] ?? 'default'}>
                              {categoryLabel[cat] ?? cat}
                            </Badge>
                            <Badge variant={isSuccess ? 'success' : 'danger'}>
                              {isSuccess ? 'Success' : 'Failure'}
                            </Badge>
                          </div>

                          <p className="text-sm font-medium text-cyan-100">{entry.action}</p>
                          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                            {summary}
                          </p>
                        </div>
                      </div>

                      <div className="flex sm:flex-col items-start sm:items-end gap-2 sm:gap-1 shrink-0 text-xs text-slate-200">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="w-3.5 h-3.5 text-cyan-200" />
                          {date}
                        </span>
                        <span className="inline-flex items-center gap-1.5 tabular-nums text-cyan-100">
                          <Clock className="w-3.5 h-3.5 text-violet-200" />
                          {time}
                        </span>
                      </div>
                    </div>

                    {entry.target_label && (
                      <div className="pt-2 border-t border-white/10 flex items-center gap-2 flex-wrap text-xs text-slate-200">
                        <span className="text-slate-300 font-medium capitalize">
                          Target {entry.target_type || 'record'}:
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-white/10 border border-white/20 text-white font-medium">
                          {entry.target_label}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </Card>

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-200">
        <p className="tabular-nums">
          Showing {records.length === 0 ? 0 : (page - 1) * PAGE_SIZE + 1}–
          {(page - 1) * PAGE_SIZE + records.length} of {totalCount} activity record(s)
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
