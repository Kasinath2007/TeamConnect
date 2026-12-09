import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Calendar,
  CheckCircle2,
  Clock,
  FolderKanban,
  PauseCircle,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageLoadingSkeleton,
  StatsCard,
  ToastBanner,
} from '../components/ui'
import { SplitReveal } from '../components/animations'
import { useAuth } from '../hooks/useAuth'
import {
  createProject,
  fetchMemberDirectory,
  fetchProjects,
  fetchTeams,
} from '../services/teamconnect'
import type {
  MemberDirectoryItem,
  ProjectStatus,
  ProjectSummary,
  TeamSummary,
} from '../types/database'

const statusBadgeVariant: Record<ProjectStatus, 'info' | 'warning' | 'success' | 'danger'> = {
  planned: 'info',
  ongoing: 'warning',
  completed: 'success',
  on_hold: 'danger',
}

const statusLabel: Record<ProjectStatus, string> = {
  planned: 'Planned',
  ongoing: 'Ongoing',
  completed: 'Completed',
  on_hold: 'On Hold',
}

export default function Projects() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'

  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [teams, setTeams] = useState<TeamSummary[]>([])
  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | ProjectStatus>('all')

  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [teamId, setTeamId] = useState('')
  const [leaderId, setLeaderId] = useState('')
  const [status, setStatus] = useState<ProjectStatus>('planned')
  const [progress, setProgress] = useState(0)
  const [startDate, setStartDate] = useState('')
  const [expectedCompletionDate, setExpectedCompletionDate] = useState('')
  const [actualCompletionDate, setActualCompletionDate] = useState('')
  const [outcome, setOutcome] = useState('')
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)

  const loadData = useCallback(async () => {
    try {
      setError(null)
      const [projectList, teamList, memberList] = await Promise.all([
        fetchProjects(),
        isAdmin ? fetchTeams() : Promise.resolve([]),
        isAdmin ? fetchMemberDirectory({ includeAllStatuses: false }) : Promise.resolve([]),
      ])
      setProjects(projectList)
      setTeams(teamList)
      setMembers(memberList)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load projects.')
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const counts = useMemo(
    () => ({
      total: projects.length,
      completed: projects.filter((p) => p.status === 'completed').length,
      ongoing: projects.filter((p) => p.status === 'ongoing').length,
      planned: projects.filter((p) => p.status === 'planned').length,
      onHold: projects.filter((p) => p.status === 'on_hold').length,
    }),
    [projects],
  )

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return projects.filter((project) => {
      if (statusFilter !== 'all' && project.status !== statusFilter) {
        return false
      }
      if (q) {
        return (
          project.name.toLowerCase().includes(q) ||
          project.description.toLowerCase().includes(q) ||
          (project.team?.name ?? '').toLowerCase().includes(q) ||
          (project.leader?.full_name ?? '').toLowerCase().includes(q)
        )
      }
      return true
    })
  }, [projects, searchQuery, statusFilter])

  function toggleMember(memberId: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId],
    )
  }

  function resetForm() {
    setName('')
    setDescription('')
    setTeamId('')
    setLeaderId('')
    setStatus('planned')
    setProgress(0)
    setStartDate('')
    setExpectedCompletionDate('')
    setActualCompletionDate('')
    setOutcome('')
    setSelectedMemberIds([])
  }

  async function handleCreateProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !name.trim()) return

    try {
      setSaving(true)
      setError(null)
      await createProject(user.id, {
        name,
        description,
        team_id: teamId || null,
        leader_id: leaderId || null,
        status,
        progress: Number(progress) || 0,
        start_date: startDate || null,
        expected_completion_date: expectedCompletionDate || null,
        actual_completion_date: actualCompletionDate || null,
        outcome,
        member_ids: selectedMemberIds,
      })
      setSaveSuccess(true)
      setTimeout(() => {
        setSaveSuccess(false)
        resetForm()
        setModalOpen(false)
      }, 700)
      await loadData()
    } catch (err) {
      setSaveSuccess(false)
      setError(err instanceof Error ? err.message : 'Unable to create project.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <SplitReveal as="h1" className="section-title" text="Projects" />
          <p className="section-subtitle mt-1">
            Track project timelines, status, leaders, and final outcomes across teams.
          </p>
        </div>
        {isAdmin && (
          <Button
            icon={<Plus className="w-4 h-4" />}
            onClick={() => {
              resetForm()
              setModalOpen(true)
            }}
          >
            New Project
          </Button>
        )}
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <StatsCard
          icon={<FolderKanban className="w-5 h-5" />}
          label="Total Projects"
          value={counts.total}
          accent="violet"
        />
        <StatsCard
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Completed"
          value={counts.completed}
          accent="cyan"
        />
        <StatsCard
          icon={<Clock className="w-5 h-5" />}
          label="Ongoing"
          value={counts.ongoing}
          accent="blue"
        />
        <StatsCard
          icon={<Sparkles className="w-5 h-5" />}
          label="Planned"
          value={counts.planned}
          accent="pink"
        />
        <StatsCard
          icon={<PauseCircle className="w-5 h-5" />}
          label="On Hold"
          value={counts.onHold}
          accent="violet"
        />
      </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {/* Search & Status Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
          <input
            type="text"
            value={searchQuery}
            aria-label="Search projects by name, team, or leader"
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects by name, team, or leader..."
            className="input-field pl-10"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | ProjectStatus)}
          className="input-field sm:w-48"
          aria-label="Filter by project status"
        >
          <option value="all">All Statuses</option>
          <option value="planned">Planned</option>
          <option value="ongoing">Ongoing</option>
          <option value="completed">Completed</option>
          <option value="on_hold">On Hold</option>
        </select>
      </div>

      {loading ? (
        <PageLoadingSkeleton cards={3} />
      ) : filteredProjects.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderKanban className="w-7 h-7" />}
            title="No projects found"
            description={
              isAdmin
                ? 'Create a project to assign a team, project leader, timeline, and status.'
                : 'No projects match your current filters.'
            }
            action={
              isAdmin ? (
                <Button icon={<Plus className="w-4 h-4" />} onClick={() => setModalOpen(true)}>
                  New Project
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredProjects.map((project) => {
            const leaderName =
              project.leader?.full_name || project.leader?.display_name || project.leader?.member_id
            const expectedDate = project.expected_completion_date || project.completion_date
            return (
              <Link key={project.id} to={`/projects/${project.id}`} className="block">
                <Card hover>
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="w-11 h-11 bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 rounded-2xl flex items-center justify-center shrink-0 text-cyan-100">
                        <FolderKanban className="w-5 h-5" />
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-semibold text-white">{project.name}</h3>
                          <Badge variant={statusBadgeVariant[project.status]}>
                            {statusLabel[project.status]}
                          </Badge>
                          {project.team && (
                            <Badge variant="default">{project.team.name}</Badge>
                          )}
                        </div>
                        <p className="text-sm text-slate-200 line-clamp-2">
                          {project.description || 'No description provided.'}
                        </p>
                        <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-slate-200">
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-cyan-200" />
                            Start: {project.start_date || 'TBD'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-cyan-200" />
                            Expected: {expectedDate || 'TBD'}
                          </span>
                          {project.actual_completion_date && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-emerald-300" />
                              Actual: {project.actual_completion_date}
                            </span>
                          )}
                          {project.outcome && (
                            <span className="truncate max-w-xs">
                              Outcome: <strong className="text-white">{project.outcome}</strong>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between lg:justify-end gap-5 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-white/15">
                      <div className="flex items-center gap-2">
                        <Avatar
                          name={leaderName || 'Unassigned'}
                          src={project.leader?.resolved_avatar_url ?? undefined}
                          size="sm"
                        />
                        <div className="text-xs">
                          <p className="text-slate-300">Project Leader</p>
                          <p className="font-medium text-white">
                            {leaderName || 'Unassigned'}
                          </p>
                        </div>
                      </div>
                      <div className="w-28 space-y-1">
                        <div className="flex justify-between text-xs text-slate-200">
                          <span>Progress</span>
                          <span className="font-semibold text-white tabular-nums">{project.progress}%</span>
                        </div>
                        <div className="w-full h-2 bg-white/12 rounded-full overflow-hidden border border-white/15">
                          <div
                            className="h-full bg-gradient-to-r from-cyan-300 via-violet-400 to-pink-400 rounded-full transition-all duration-300"
                            style={{ width: `${project.progress}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </Card>
              </Link>
            )
          })}
        </div>
      )}

      {/* Create Project Modal (Admin) */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create New Project"
        subtitle="Assign a team, leader, timeline, status, and final outcome."
        maxWidth="xl"
        isSubmitting={saving}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="create-project-form"
              disabled={saving || !name.trim()}
              loading={saving}
              loadingText="Creating..."
              success={saveSuccess}
              successText="Created!"
            >
              Create Project
            </Button>
          </div>
        }
      >
        <form id="create-project-form" onSubmit={handleCreateProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="projName" className="block text-sm font-medium text-slate-100 mb-1">
                Project Name *
              </label>
              <input
                id="projName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Customer Portal v2"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="projStatus" className="block text-sm font-medium text-slate-100 mb-1">
                Status
              </label>
              <select
                id="projStatus"
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="input-field"
              >
                <option value="planned">Planned</option>
                <option value="ongoing">Ongoing</option>
                <option value="completed">Completed</option>
                <option value="on_hold">On Hold</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="projDesc" className="block text-sm font-medium text-slate-100 mb-1">
              Description
            </label>
            <textarea
              id="projDesc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Project goals and scope..."
              className="input-field resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="projTeam" className="block text-sm font-medium text-slate-100 mb-1">
                Assigned Team
              </label>
              <select
                id="projTeam"
                value={teamId}
                onChange={(e) => setTeamId(e.target.value)}
                className="input-field"
              >
                <option value="">Unassigned</option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="projLeader" className="block text-sm font-medium text-slate-100 mb-1">
                Project Leader
              </label>
              <select
                id="projLeader"
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
                className="input-field"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {(m.full_name || m.member_id)} ({m.member_id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="projStart" className="block text-xs font-medium text-slate-100 mb-1">
                Start Date
              </label>
              <input
                id="projStart"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="projExp" className="block text-xs font-medium text-slate-100 mb-1">
                Expected Completion
              </label>
              <input
                id="projExp"
                type="date"
                value={expectedCompletionDate}
                onChange={(e) => setExpectedCompletionDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="projAct" className="block text-xs font-medium text-slate-100 mb-1">
                Actual Completion
              </label>
              <input
                id="projAct"
                type="date"
                value={actualCompletionDate}
                onChange={(e) => setActualCompletionDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="projProg" className="block text-xs font-medium text-slate-100 mb-1">
                Progress ({status === 'completed' ? 100 : progress}%)
              </label>
              <input
                id="projProg"
                type="number"
                min={0}
                max={100}
                value={status === 'completed' ? 100 : progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                disabled={status === 'completed'}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label htmlFor="projOutcome" className="block text-sm font-medium text-slate-100 mb-1">
              Final Outcome
            </label>
            <input
              id="projOutcome"
              type="text"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="Expected or delivered outcome..."
              className="input-field"
            />
          </div>

          <div>
            <p className="text-sm font-medium text-slate-100 mb-2">Additional Project Members</p>
            <div className="max-h-36 overflow-y-auto border border-white/20 rounded-2xl bg-white/10 p-3 space-y-2">
              {members.length === 0 ? (
                <p className="text-xs text-slate-300">No approved members available.</p>
              ) : (
                members.map((m) => (
                  <label key={m.id} className="flex items-center gap-2.5 text-sm text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.includes(m.id)}
                      onChange={() => toggleMember(m.id)}
                      className="rounded border-white/40 text-violet-500 accent-violet-400"
                    />
                    <span>
                      {m.full_name || m.member_id}{' '}
                      <span className="text-xs text-slate-300">({m.member_id})</span>
                    </span>
                  </label>
                ))
              )}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  )
}
