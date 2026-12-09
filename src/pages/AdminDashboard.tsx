import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  FolderKanban,
  MessageSquare,
  Settings2,
  Shield,
  ShieldCheck,
  UserCheck,
  Users,
  UsersRound,
  X,
} from 'lucide-react'
import {
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  EmptyState,
  PageLoadingSkeleton,
  StatsCard,
  ToastBanner,
} from '../components/ui'
import { SplitReveal, LayeredParallax } from '../components/animations'
import { useAuth } from '../hooks/useAuth'
import {
  fetchDashboardData,
  updateMemberApprovalStatus,
  type DashboardData,
} from '../services/teamconnect'
import { getUserDisplayName } from '../types/auth'

export default function AdminDashboard() {
  const { user, profile } = useAuth()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [actionId, setActionId] = useState<string | null>(null)

  const displayName =
    profile?.full_name?.trim() ||
    profile?.display_name?.trim() ||
    getUserDisplayName(user?.email, user?.user_metadata?.full_name)

  const loadDashboard = useCallback(async () => {
    try {
      setError(null)
      const result = await fetchDashboardData(true)
      setData(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard data.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadDashboard()
  }, [loadDashboard])

  async function handleApproval(targetId: string, status: 'approved' | 'rejected', name: string) {
    if (!user) return
    try {
      setActionId(targetId)
      await updateMemberApprovalStatus(user.id, targetId, status, name)
      await loadDashboard()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update approval status.')
    } finally {
      setActionId(null)
    }
  }

  if (loading) {
    return <PageLoadingSkeleton cards={4} />
  }

  const stats = data?.stats ?? {
    totalRegisteredMembers: 0,
    totalApprovedMembers: 0,
    pendingApprovals: 0,
    totalTeams: 0,
    totalProjects: 0,
    completedProjects: 0,
    ongoingProjects: 0,
    plannedProjects: 0,
    onHoldProjects: 0,
    availableRoles: 0,
  }

  const maxTeamDist = Math.max(
    1,
    ...(data?.memberDistributionByTeam.map((item) => item.count) ?? [0]),
  )
  const maxRoleDist = Math.max(
    1,
    ...(data?.memberDistributionByRole.map((item) => item.count) ?? [0]),
  )

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Header with Layered Parallax ambient backdrop */}
      <LayeredParallax
        speedBg={-0.12}
        speedMid={-0.04}
        backgroundLayer={
          <div className="absolute -top-16 -left-12 w-96 h-96 rounded-full bg-violet-600/15 blur-[100px] pointer-events-none" />
        }
        midgroundLayer={
          <div className="absolute top-0 right-1/4 w-72 h-72 rounded-full bg-cyan-500/12 blur-[90px] pointer-events-none" />
        }
        className="rounded-3xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-1">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <SplitReveal as="h1" className="section-title" text="Admin Dashboard" />
              <Badge variant="info">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Admin
                </span>
              </Badge>
            </div>
            <p className="section-subtitle mt-1">
              Welcome back, {displayName}. Live overview of your organization.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link to="/chat">
              <Button variant="aqua" size="sm" icon={<MessageSquare className="w-4 h-4" />}>
                Group Chat
              </Button>
            </Link>
            <Link to="/admin/control">
              <Button size="sm" icon={<Settings2 className="w-4 h-4" />}>
                Open Admin Control Panel
              </Button>
            </Link>
          </div>
        </div>
      </LayeredParallax>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {/* Primary Stats Grid (all dynamic) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          icon={<Users className="w-5 h-5" />}
          label="Total Registered Members"
          value={stats.totalRegisteredMembers}
          accent="violet"
        />
        <StatsCard
          icon={<UserCheck className="w-5 h-5" />}
          label="Approved Members"
          value={stats.totalApprovedMembers}
          accent="cyan"
        />
        <StatsCard
          icon={<UsersRound className="w-5 h-5" />}
          label="Total Teams"
          value={stats.totalTeams}
          accent="pink"
        />
        <StatsCard
          icon={<Shield className="w-5 h-5" />}
          label="Available Roles"
          value={stats.availableRoles}
          accent="blue"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatsCard
          icon={<FolderKanban className="w-5 h-5" />}
          label="Total Projects"
          value={stats.totalProjects}
          accent="blue"
        />
        <StatsCard
          icon={<Clock className="w-5 h-5" />}
          label="Ongoing Projects"
          value={stats.ongoingProjects}
          accent="pink"
        />
        <StatsCard
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Completed Projects"
          value={stats.completedProjects}
          accent="cyan"
        />
      </div>

      {/* Pending Approvals Queue */}
      {data && data.pendingMembers.length > 0 && (
        <Card variant="iridescent">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-200" />
              <h2 className="text-lg font-semibold text-white">
                Pending Member Approvals ({data.pendingMembers.length})
              </h2>
            </div>
            <Link to="/admin/control" className="text-sm text-cyan-200 hover:text-white transition-colors">
              Manage in Control Panel
            </Link>
          </div>
          <div className="space-y-3">
            {data.pendingMembers.map((member) => {
              const name = member.full_name || member.display_name || member.member_id
              return (
                <div
                  key={member.id}
                  className="glass-subcard p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={name}
                      src={member.resolved_avatar_url ?? undefined}
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Link
                          to={`/members/${member.id}`}
                          className="font-semibold text-white hover:underline truncate"
                        >
                          {name}
                        </Link>
                        <Badge variant="info">{member.member_id}</Badge>
                        <Badge variant="warning">Pending</Badge>
                      </div>
                      <p className="text-sm text-slate-200 truncate">
                        {[member.job_title, member.department].filter(Boolean).join(' • ') ||
                          'No department specified'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      disabled={actionId === member.id}
                      onClick={() => void handleApproval(member.id, 'approved', name)}
                      icon={<Check className="w-4 h-4" />}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={actionId === member.id}
                      onClick={() => void handleApproval(member.id, 'rejected', name)}
                      icon={<X className="w-4 h-4" />}
                    >
                      Reject
                    </Button>
                  </div>
                </div>
              )
            })}
          </div>
        </Card>
      )}

      {/* Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-white">Member Distribution by Team</h2>
            <Link
              to="/teams"
              className="text-sm text-cyan-200 hover:text-white flex items-center gap-1 transition-colors"
            >
              Teams <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {data && data.memberDistributionByTeam.length > 0 ? (
            <div className="space-y-3.5">
              {data.memberDistributionByTeam.map((item) => (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-white">{item.name}</span>
                    <span className="text-slate-200 tabular-nums">{item.count} members</span>
                  </div>
                  <div className="w-full h-2.5 bg-white/12 rounded-full overflow-hidden border border-white/15">
                    <div
                      className="h-full bg-gradient-to-r from-violet-400 via-indigo-400 to-cyan-300 rounded-full transition-all duration-300 shadow-[0_0_12px_rgba(124,77,255,0.55)]"
                      style={{ width: `${Math.round((item.count / maxTeamDist) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<UsersRound className="w-7 h-7" />}
              title="No teams created yet"
              description="Create your first team to start organizing members."
            />
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-white">Member Distribution by Role</h2>
            <Link
              to="/roles"
              className="text-sm text-cyan-200 hover:text-white flex items-center gap-1 transition-colors"
            >
              Roles <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {data && data.memberDistributionByRole.length > 0 ? (
            <div className="space-y-3.5">
              {data.memberDistributionByRole.map((item) => (
                <div key={item.name} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-white">{item.name}</span>
                    <span className="text-slate-200 tabular-nums">{item.count} assigned</span>
                  </div>
                  <div className="w-full h-2.5 bg-white/12 rounded-full overflow-hidden border border-white/15">
                    <div
                      className="h-full bg-gradient-to-r from-pink-400 via-violet-400 to-cyan-300 rounded-full transition-all duration-300 shadow-[0_0_12px_rgba(236,72,153,0.45)]"
                      style={{ width: `${Math.round((item.count / maxRoleDist) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<Shield className="w-7 h-7" />}
              title="No organizational roles"
              description="Add organizational roles to assign responsibilities."
            />
          )}
        </Card>
      </div>

      {/* Team Overview & Project Progress */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-white">Team Overview</h2>
            <Link
              to="/teams"
              className="text-sm text-cyan-200 hover:text-white flex items-center gap-1 transition-colors"
            >
              All teams <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {data && data.teams.length > 0 ? (
            <div className="space-y-3">
              {data.teams.slice(0, 5).map((team) => (
                <Link
                  key={team.id}
                  to={`/teams/${team.id}`}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl glass-subcard"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-white truncate">{team.name}</p>
                    <p className="text-xs text-slate-200 truncate">
                      Leader: {team.leader?.full_name || team.leader?.member_id || 'Unassigned'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <AvatarStack
                      members={team.membersPreview.map((m) => ({
                        id: m.id,
                        name: m.name,
                        src: m.resolved_avatar_url,
                      }))}
                    />
                    <Badge variant={team.isFull ? 'danger' : 'info'}>
                      {team.memberCount}/{team.max_members}
                    </Badge>
                    <Badge variant="success">{team.completedProjectCount} done</Badge>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-200 py-6 text-center">No teams created yet.</p>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-white">Project Progress</h2>
            <Link
              to="/projects"
              className="text-sm text-cyan-200 hover:text-white flex items-center gap-1 transition-colors"
            >
              All projects <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {data && data.projects.length > 0 ? (
            <div className="space-y-3">
              {data.projects.slice(0, 5).map((project) => (
                <Link
                  key={project.id}
                  to={`/projects/${project.id}`}
                  className="block p-3.5 rounded-2xl glass-subcard space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-white truncate">{project.name}</span>
                    <Badge
                      variant={
                        project.status === 'completed'
                          ? 'success'
                          : project.status === 'ongoing'
                            ? 'warning'
                            : project.status === 'on_hold'
                              ? 'danger'
                              : 'info'
                      }
                    >
                      {project.status === 'on_hold' ? 'On Hold' : project.status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="flex-1 h-2 bg-white/12 rounded-full overflow-hidden border border-white/15">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-300 to-violet-400 rounded-full"
                        style={{ width: `${project.progress}%` }}
                      />
                    </div>
                    <span className="text-xs font-medium text-slate-100 w-9 text-right tabular-nums">
                      {project.progress}%
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-200 py-6 text-center">No projects created yet.</p>
          )}
        </Card>
      </div>

      {/* Recent Activity Logs */}
      <Card>
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-semibold text-white">Recent Activity Logs</h2>
          <Badge variant="default">{data?.recentActivities.length ?? 0} recent</Badge>
        </div>
        {data && data.recentActivities.length > 0 ? (
          <div className="space-y-3">
            {data.recentActivities.map((activity) => (
              <div
                key={activity.id}
                className="flex items-start justify-between gap-4 p-3.5 rounded-2xl glass-subcard"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Avatar name={activity.actorName} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm text-white">
                      <span className="font-semibold">{activity.actorName}</span>{' '}
                      <span className="text-slate-200">{activity.action}</span>
                    </p>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {new Date(activity.created_at).toLocaleString()}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-200 py-4">
            No administrative activities recorded yet.
          </p>
        )}
      </Card>
    </div>
  )
}
