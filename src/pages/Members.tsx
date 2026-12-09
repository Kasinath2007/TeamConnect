import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpDown,
  Check,
  Search,
  UserCheck,
  Users,
  UserX,
  X,
} from 'lucide-react'
import { Avatar, Badge, Button, Card, EmptyState, PageLoadingSkeleton, PresenceBadge, ToastBanner } from '../components/ui'
import { SplitReveal } from '../components/animations'
import { useAuth } from '../hooks/useAuth'
import { usePresence } from '../hooks/usePresence'
import { isUserCurrentlyActive } from '../utils/validation'
import {
  fetchMemberDirectory,
  fetchRoles,
  fetchTeams,
  updateMemberApprovalStatus,
} from '../services/teamconnect'
import type { ApprovalStatus, MemberDirectoryItem } from '../types/database'

const statusBadgeVariant: Record<ApprovalStatus, 'success' | 'warning' | 'danger' | 'default'> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
  suspended: 'danger',
}

export default function Members() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const [searchParams, setSearchParams] = useSearchParams()

  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [teams, setTeams] = useState<Array<{ id: string; name: string }>>([])
  const [roles, setRoles] = useState<Array<{ id: string; name: string }>>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionId, setActionId] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') ?? '')
  const [selectedTeam, setSelectedTeam] = useState<string>('all')
  const [selectedRole, setSelectedRole] = useState<string>('all')
  const [selectedStatus, setSelectedStatus] = useState<string>(isAdmin ? 'all' : 'approved')
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc')

  const { getUserPresence } = usePresence()
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setTick((t) => t + 1)
    }, 15_000)
    return () => window.clearInterval(timer)
  }, [])

  // Calculate live presence counts across directory members
  const { totalMembers, activeMembers, inactiveMembers } = useMemo(() => {
    void tick
    // Only count approved directory accounts (or directory members if no approved filter applied)
    const approvedList = members.filter((m) => m.approval_status === 'approved')
    const pool = approvedList.length > 0 ? approvedList : members
    let active = 0
    for (const m of pool) {
      const live = getUserPresence(m.id, m.is_online, m.last_seen_at)
      if (isUserCurrentlyActive(live.is_online, live.last_seen_at)) {
        active++
      }
    }
    return {
      totalMembers: pool.length,
      activeMembers: active,
      inactiveMembers: Math.max(0, pool.length - active),
    }
  }, [members, getUserPresence, tick])

  useEffect(() => {
    const q = searchParams.get('q') ?? ''
    setSearchQuery(q)
  }, [searchParams])

  const loadData = useCallback(async () => {
    try {
      setError(null)
      const [memberList, teamList, roleList] = await Promise.all([
        fetchMemberDirectory({
          includeAllStatuses: isAdmin,
          includeAuthRoles: isAdmin,
          adminAccessToken: undefined,
        }),
        fetchTeams(),
        fetchRoles(),
      ])
      setMembers(memberList)
      setTeams(teamList.map((t) => ({ id: t.id, name: t.name })))
      setRoles(roleList.map((r) => ({ id: r.id, name: r.name })))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load members.')
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => {
    void loadData()
  }, [loadData])

  async function handleQuickStatus(
    targetUserId: string,
    status: ApprovalStatus,
    name: string,
  ) {
    if (!user) return
    try {
      setActionId(targetUserId)
      await updateMemberApprovalStatus(user.id, targetUserId, status, name)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update member status.')
    } finally {
      setActionId(null)
    }
  }

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()

    return members
      .filter((member) => {
        if (!isAdmin && member.approval_status !== 'approved') {
          return false
        }
        if (isAdmin && selectedStatus !== 'all' && member.approval_status !== selectedStatus) {
          return false
        }
        if (selectedTeam !== 'all' && !member.teams.some((t) => t.id === selectedTeam)) {
          return false
        }
        if (selectedRole !== 'all' && !member.roles.some((r) => r.id === selectedRole)) {
          return false
        }
        if (q) {
          const name = (member.full_name || member.display_name || '').toLowerCase()
          const memberId = member.member_id.toLowerCase()
          const dept = (member.department || '').toLowerCase()
          return name.includes(q) || memberId.includes(q) || dept.includes(q)
        }
        return true
      })
      .sort((a, b) => {
        const nameA = (a.full_name || a.display_name || a.member_id).toLowerCase()
        const nameB = (b.full_name || b.display_name || b.member_id).toLowerCase()
        return sortOrder === 'asc'
          ? nameA.localeCompare(nameB)
          : nameB.localeCompare(nameA)
      })
  }, [isAdmin, members, searchQuery, selectedRole, selectedStatus, selectedTeam, sortOrder])

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <SplitReveal as="h1" className="section-title" text="Members" />
          <p className="section-subtitle mt-1">
            {isAdmin
              ? 'Browse approved members, review pending registrations, and manage accounts.'
              : 'Browse approved team members and open their detailed profiles.'}
          </p>
        </div>
        <Badge variant="info">{filteredMembers.length} shown</Badge>
      </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {/* Member Presence Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
        {/* Total Members */}
        <div className="liquid-glass-card p-4 rounded-2xl flex items-center justify-between border border-white/10 hover:border-cyan-400/30 transition-all">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
              Total Members
            </p>
            <p className="text-2xl sm:text-3xl font-bold text-white tracking-tight tabular-nums mt-0.5">
              {totalMembers}
              <span className="text-base sm:text-lg font-normal text-slate-400 ml-1">/ 20</span>
            </p>
            <p className="text-xs text-slate-400 mt-0.5 truncate">
              {totalMembers >= 20
                ? 'Workspace capacity reached (20/20)'
                : `${20 - totalMembers} workspace spot${20 - totalMembers === 1 ? '' : 's'} available`}
            </p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-500/20 to-blue-600/20 border border-cyan-400/30 flex items-center justify-center shrink-0 text-cyan-300 shadow-sm shadow-cyan-500/10">
            <Users className="w-6 h-6" />
          </div>
        </div>

        {/* Active Members */}
        <div className="liquid-glass-card p-4 rounded-2xl flex items-center justify-between border border-emerald-500/30 bg-emerald-500/[0.04] hover:border-emerald-400/50 transition-all">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse ring-2 ring-emerald-950/40" />
              <p className="text-xs font-semibold text-emerald-300 uppercase tracking-wider">
                Active Members
              </p>
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-white tracking-tight tabular-nums mt-0.5">
              {activeMembers}
            </p>
            <p className="text-xs text-emerald-400/90 mt-0.5 truncate">Active in last 5m</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-emerald-500/20 to-teal-600/20 border border-emerald-400/30 flex items-center justify-center shrink-0 text-emerald-300 shadow-sm shadow-emerald-500/10">
            <UserCheck className="w-6 h-6" />
          </div>
        </div>

        {/* Inactive Members */}
        <div className="liquid-glass-card p-4 rounded-2xl flex items-center justify-between border border-slate-500/20 hover:border-slate-400/40 transition-all">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              <p className="text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Inactive Members
              </p>
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-white tracking-tight tabular-nums mt-0.5">
              {inactiveMembers}
            </p>
            <p className="text-xs text-slate-400 mt-0.5 truncate">Idle or offline</p>
          </div>
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-slate-500/20 to-slate-700/20 border border-slate-400/30 flex items-center justify-center shrink-0 text-slate-300">
            <UserX className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <Card padding="sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
            <input
              type="text"
              value={searchQuery}
              aria-label="Search members by name or Member ID"
              onChange={(e) => {
                const value = e.target.value
                setSearchQuery(value)
                if (value.trim()) {
                  setSearchParams({ q: value })
                } else {
                  setSearchParams({})
                }
              }}
              placeholder="Search by name or Member ID (e.g. TC001)..."
              className="input-field pl-10 py-2 text-sm"
            />
          </div>

          <select
            value={selectedTeam}
            onChange={(e) => setSelectedTeam(e.target.value)}
            className="input-field py-2 text-sm"
            aria-label="Filter by team"
          >
            <option value="all">All Teams</option>
            {teams.map((team) => (
              <option key={team.id} value={team.id}>
                {team.name}
              </option>
            ))}
          </select>

          <select
            value={selectedRole}
            onChange={(e) => setSelectedRole(e.target.value)}
            className="input-field py-2 text-sm"
            aria-label="Filter by role"
          >
            <option value="all">All Roles</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>

          <div className="flex gap-2">
            {isAdmin && (
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="input-field py-2 text-sm flex-1"
                aria-label="Filter by account status"
              >
                <option value="all">All Statuses</option>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
                <option value="suspended">Suspended</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full border border-white/25 bg-white/12 hover:bg-white/22 text-sm font-medium text-white shrink-0 transition-colors"
              title="Toggle alphabetical sort"
            >
              <ArrowUpDown className="w-4 h-4" />
              {sortOrder === 'asc' ? 'A–Z' : 'Z–A'}
            </button>
          </div>
        </div>
      </Card>

      {loading ? (
        <PageLoadingSkeleton cards={3} />
      ) : filteredMembers.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="w-7 h-7" />}
            title="No matching members found"
            description="Try clearing your search or adjusting the team, role, or status filters."
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredMembers.map((member) => {
            const name = member.full_name || member.display_name || member.member_id
            return (
              <Card key={member.id} hover className="flex flex-col justify-between gap-4">
                <Link to={`/members/${member.id}`} className="block group">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={name}
                        src={member.resolved_avatar_url ?? undefined}
                        size="lg"
                        glow
                      />
                      <div className="min-w-0">
                        <h3 className="font-semibold text-white group-hover:text-cyan-200 truncate transition-colors">
                          {name}
                        </h3>
                        <p className="text-xs font-medium text-cyan-200">
                          {member.member_id}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Badge variant={statusBadgeVariant[member.approval_status]}>
                        {member.approval_status}
                      </Badge>
                      <PresenceBadge
                        userId={member.id}
                        isOnline={member.is_online}
                        lastSeenAt={member.last_seen_at}
                        compact
                      />
                    </div>
                  </div>

                  <div className="mt-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Department</span>
                      <span className="font-medium text-white truncate">
                        {member.department || 'Not set'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Team</span>
                      <span className="font-medium text-white truncate">
                        {member.teams.length > 0
                          ? member.teams.map((t) => t.name).join(', ')
                          : 'Unassigned'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Role</span>
                      <span className="font-medium text-white truncate">
                        {member.roles.length > 0
                          ? member.roles.map((r) => r.name).join(', ')
                          : 'Unassigned'}
                      </span>
                    </div>
                  </div>
                </Link>

                <div className="pt-3 border-t border-white/15 flex items-center justify-between gap-2">
                  <Link
                    to={`/members/${member.id}`}
                    className="text-sm font-medium text-cyan-200 hover:text-white transition-colors"
                  >
                    View Profile →
                  </Link>
                  {isAdmin && member.approval_status === 'pending' && (
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        disabled={actionId === member.id}
                        onClick={() => void handleQuickStatus(member.id, 'approved', name)}
                        icon={<Check className="w-3.5 h-3.5" />}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={actionId === member.id}
                        onClick={() => void handleQuickStatus(member.id, 'rejected', name)}
                        icon={<X className="w-3.5 h-3.5" />}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
