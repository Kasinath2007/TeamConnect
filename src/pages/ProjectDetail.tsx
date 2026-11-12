import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Calendar,
  Edit3,
  FolderKanban,
  Trash2,
  UsersRound,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Modal,
  PageLoadingSkeleton,
  ToastBanner,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import {
  deleteProject,
  fetchMemberDirectory,
  fetchProjectDetail,
  fetchTeams,
  updateProject,
  type ProjectDetailData,
} from '../services/teamconnect'
import type { MemberDirectoryItem, ProjectStatus, TeamSummary } from '../types/database'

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

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>()
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const navigate = useNavigate()

  const [detail, setDetail] = useState<ProjectDetailData | null>(null)
  const [teams, setTeams] = useState<TeamSummary[]>([])
  const [allMembers, setAllMembers] = useState<MemberDirectoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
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
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadData = useCallback(async () => {
    if (!id) return
    try {
      setError(null)
      const [projectData, teamList, memberList] = await Promise.all([
        fetchProjectDetail(id),
        isAdmin ? fetchTeams() : Promise.resolve([]),
        isAdmin ? fetchMemberDirectory({ includeAllStatuses: false }) : Promise.resolve([]),
      ])
      setDetail(projectData)
      setTeams(teamList)
      setAllMembers(memberList)
      if (projectData) {
        setName(projectData.project.name)
        setDescription(projectData.project.description)
        setTeamId(projectData.project.team_id ?? '')
        setLeaderId(projectData.project.leader_id ?? '')
        setStatus(projectData.project.status)
        setProgress(projectData.project.progress)
        setStartDate(projectData.project.start_date ?? '')
        setExpectedCompletionDate(
          projectData.project.expected_completion_date ??
            projectData.project.completion_date ??
            '',
        )
        setActualCompletionDate(projectData.project.actual_completion_date ?? '')
        setOutcome(projectData.project.outcome)
        setSelectedMemberIds(projectData.members.map((m) => m.profile.id))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load project details.')
    } finally {
      setLoading(false)
    }
  }, [id, isAdmin])

  useEffect(() => {
    void loadData()
  }, [loadData])

  function toggleMember(memberId: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((item) => item !== memberId) : [...prev, memberId],
    )
  }

  async function handleSaveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !detail || !name.trim()) return

    try {
      setSaving(true)
      setError(null)
      await updateProject(user.id, detail.project.id, {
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
      setEditOpen(false)
      await loadData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update project.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteProject() {
    if (!user || !detail) return
    try {
      setDeleting(true)
      await deleteProject(user.id, detail.project.id, detail.project.name)
      navigate('/projects', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete project.')
      setDeleting(false)
      setDeleteOpen(false)
    }
  }

  if (loading) {
    return <PageLoadingSkeleton cards={3} />
  }

  if (!detail) {
    return (
      <Card className="text-center py-12 space-y-4">
        <p className="text-lg font-semibold text-white">Project not found</p>
        <Link to="/projects">
          <Button variant="secondary" icon={<ArrowLeft className="w-4 h-4" />}>
            Back to Projects
          </Button>
        </Link>
      </Card>
    )
  }

  const { project, team, leader, members } = detail
  const leaderName = leader?.full_name || leader?.display_name || leader?.member_id
  const expectedDate = project.expected_completion_date || project.completion_date

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/projects"
          className="inline-flex items-center gap-2 text-sm font-medium text-cyan-200 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Projects
        </Link>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<Edit3 className="w-4 h-4" />}
              onClick={() => setEditOpen(true)}
            >
              Edit Project
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={<Trash2 className="w-4 h-4" />}
              onClick={() => setDeleteOpen(true)}
            >
              Delete
            </Button>
          </div>
        )}
      </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {/* Header Card */}
      <Card variant="iridescent">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 text-cyan-100 flex items-center justify-center">
                <FolderKanban className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-bold text-white">{project.name}</h1>
              <Badge variant={statusBadgeVariant[project.status]}>
                {statusLabel[project.status]}
              </Badge>
            </div>
            <p className="text-sm text-slate-100 leading-relaxed">
              {project.description || 'No project description provided.'}
            </p>
          </div>

          <div className="w-full lg:w-64 space-y-2 shrink-0">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-200">Completion Progress</span>
              <span className="font-bold text-white tabular-nums">{project.progress}%</span>
            </div>
            <div className="w-full h-3 bg-white/15 rounded-full overflow-hidden border border-white/20">
              <div
                className="h-full bg-gradient-to-r from-cyan-300 via-violet-400 to-pink-400 rounded-full transition-all duration-300"
                style={{ width: `${project.progress}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 mt-6 pt-6 border-t border-white/20 text-sm">
          <div>
            <p className="text-xs text-slate-300 mb-1">Assigned Team</p>
            {team ? (
              <Link
                to={`/teams/${team.id}`}
                className="inline-flex items-center gap-1.5 font-semibold text-white hover:underline"
              >
                <UsersRound className="w-4 h-4 text-cyan-200" />
                {team.name}
              </Link>
            ) : (
              <p className="font-medium text-slate-200">Unassigned</p>
            )}
          </div>

          <div>
            <p className="text-xs text-slate-300 mb-1">Project Leader</p>
            {leader ? (
              <Link
                to={`/members/${leader.id}`}
                className="inline-flex items-center gap-2 font-semibold text-white hover:underline"
              >
                <Avatar
                  name={leaderName || leader.member_id}
                  src={leader.resolved_avatar_url ?? undefined}
                  size="sm"
                />
                <span>{leaderName}</span>
              </Link>
            ) : (
              <p className="font-medium text-slate-200">Unassigned</p>
            )}
          </div>

          <div>
            <p className="text-xs text-slate-300 mb-1">Start Date</p>
            <p className="inline-flex items-center gap-1.5 font-medium text-white">
              <Calendar className="w-4 h-4 text-cyan-200" />
              {project.start_date || 'Not set'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-300 mb-1">Expected Completion</p>
            <p className="inline-flex items-center gap-1.5 font-medium text-white">
              <Calendar className="w-4 h-4 text-cyan-200" />
              {expectedDate || 'Not set'}
            </p>
          </div>

          <div>
            <p className="text-xs text-slate-300 mb-1">Actual Completion</p>
            <p className="inline-flex items-center gap-1.5 font-medium text-white">
              <Calendar className="w-4 h-4 text-emerald-300" />
              {project.actual_completion_date || 'Not set'}
            </p>
          </div>
        </div>

        {project.outcome && (
          <div className="mt-5 p-4 rounded-2xl glass-subcard">
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-1">
              Final Outcome
            </p>
            <p className="text-sm text-white">{project.outcome}</p>
          </div>
        )}
      </Card>

      {/* Associated Team & Project Members */}
      <Card>
        <h2 className="text-lg font-semibold text-white mb-4">
          Associated Team Members ({members.length})
        </h2>
        {members.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {members.map((m) => {
              const mName = m.profile.full_name || m.profile.display_name || m.profile.member_id
              return (
                <Link
                  key={m.profile.id}
                  to={`/members/${m.profile.id}`}
                  className="flex items-center justify-between gap-3 p-3 rounded-2xl glass-subcard"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      name={mName}
                      src={m.profile.resolved_avatar_url ?? undefined}
                      size="md"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white truncate">{mName}</p>
                      <p className="text-xs text-slate-200 truncate">
                        {m.profile.member_id}
                        {m.roles.length > 0 ? ` • ${m.roles.map((r) => r.name).join(', ')}` : ''}
                      </p>
                    </div>
                  </div>
                  {m.isLeader && <Badge variant="info">Lead</Badge>}
                </Link>
              )
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-200">No members associated with this project yet.</p>
        )}
      </Card>

      {/* Edit Project Modal (Admin) */}
      <Modal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Project"
        subtitle="Update project details, status, timeline, outcome, and members."
        maxWidth="xl"
        isSubmitting={saving}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="edit-project-detail-form" disabled={saving || !name.trim()}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        }
      >
        <form id="edit-project-detail-form" onSubmit={handleSaveProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="editProjName" className="block text-sm font-medium text-slate-100 mb-1">
                Project Name *
              </label>
              <input
                id="editProjName"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="editProjStatus" className="block text-sm font-medium text-slate-100 mb-1">
                Status
              </label>
              <select
                id="editProjStatus"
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
            <label htmlFor="editProjDesc" className="block text-sm font-medium text-slate-100 mb-1">
              Description
            </label>
            <textarea
              id="editProjDesc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="editProjTeam" className="block text-sm font-medium text-slate-100 mb-1">
                Assigned Team
              </label>
              <select
                id="editProjTeam"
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
              <label htmlFor="editProjLeader" className="block text-sm font-medium text-slate-100 mb-1">
                Project Leader
              </label>
              <select
                id="editProjLeader"
                value={leaderId}
                onChange={(e) => setLeaderId(e.target.value)}
                className="input-field"
              >
                <option value="">Unassigned</option>
                {allMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {(m.full_name || m.member_id)} ({m.member_id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="editProjStart" className="block text-xs font-medium text-slate-100 mb-1">
                Start Date
              </label>
              <input
                id="editProjStart"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="editProjExp" className="block text-xs font-medium text-slate-100 mb-1">
                Expected Completion
              </label>
              <input
                id="editProjExp"
                type="date"
                value={expectedCompletionDate}
                onChange={(e) => setExpectedCompletionDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="editProjAct" className="block text-xs font-medium text-slate-100 mb-1">
                Actual Completion
              </label>
              <input
                id="editProjAct"
                type="date"
                value={actualCompletionDate}
                onChange={(e) => setActualCompletionDate(e.target.value)}
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="editProjProg" className="block text-xs font-medium text-slate-100 mb-1">
                Progress ({status === 'completed' ? 100 : progress}%)
              </label>
              <input
                id="editProjProg"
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
            <label htmlFor="editProjOutcome" className="block text-sm font-medium text-slate-100 mb-1">
              Final Outcome
            </label>
            <input
              id="editProjOutcome"
              type="text"
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <p className="text-sm font-medium text-slate-100 mb-2">Project Members</p>
            <div className="max-h-36 overflow-y-auto border border-white/20 rounded-2xl bg-white/10 p-3 space-y-2">
              {allMembers.map((m) => (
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
              ))}
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDeleteProject}
        title="Delete Project"
        recordLabel={project.name}
        description="This permanently deletes the project and its member assignments."
        loading={deleting}
      />
    </div>
  )
}
