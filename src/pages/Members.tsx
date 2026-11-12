import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpDown,
  Check,
  Search,
  Users,
  X,
} from 'lucide-react'
import { Avatar, Badge, Button, Card, EmptyState, PageLoadingSkeleton, PresenceBadge, ToastBanner } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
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
          <h1 className="section-title">Members</h1>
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
