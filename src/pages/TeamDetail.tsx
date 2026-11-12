import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  FolderKanban,
  Trash2,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ImageCropModal,
  Modal,
  PageLoadingSkeleton,
  ToastBanner,
} from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import {
  adminAssignTeamMembers,
  deleteTeam,
  fetchMemberDirectory,
  fetchTeamDetail,
  removeTeamPhotoAsset,
  setTeamActiveStatus,
  updateTeam,
  uploadTeamPhoto,
  validateImageFile,
  type TeamDetailData,
} from '../services/teamconnect'
import type { MemberDirectoryItem } from '../types/database'

const MAX_TEAM_CAPACITY = 5
const TARGET_MIN_TEAM_CAPACITY = 4

export default function TeamDetail() {
  const { id } = useParams<{ id: string }>()
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const navigate = useNavigate()

  const [detail, setDetail] = useState<TeamDetailData | null>(null)
  const [allMembers, setAllMembers] = useState<MemberDirectoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [leaderId, setLeaderId] = useState('')
  const [leaderResponsibilities, setLeaderResponsibilities] = useState('')
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([])
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [removeExistingPhoto, setRemoveExistingPhoto] = useState(false)
  const [rawPhotoFile, setRawPhotoFile] = useState<File | null>(null)
  const [cropOpen, setCropOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  // Dedicated Assign Members modal
  const [assignOpen, setAssignOpen] = useState(false)
  const [assignMemberIds, setAssignMemberIds] = useState<string[]>([])
  const [assigning, setAssigning] = useState(false)

  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadData = useCallback(async () => {
    if (!id) return
    try {
      setError(null)
      const [teamData, memberList] = await Promise.all([
        fetchTeamDetail(id),
        isAdmin ? fetchMemberDirectory({ includeAllStatuses: false }) : Promise.resolve([]),
      ])
      setDetail(teamData)
      setAllMembers(memberList)
      if (teamData) {
        setName(teamData.team.name)
        setDescription(teamData.team.description)
        setLeaderId(teamData.team.leader_id ?? '')
        setLeaderResponsibilities(teamData.team.leader_responsibilities)
        const currentIds = teamData.members.map((m) => m.profile.id)
        setSelectedMemberIds(currentIds)
        setAssignMemberIds(currentIds)
        setPhotoFile(null)
        setPhotoPreviewUrl(null)
        setRemoveExistingPhoto(false)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load team details.')
    } finally {
      setLoading(false)
    }
  }, [id, isAdmin])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const selectedMembersForLeader = useMemo(
    () => allMembers.filter((m) => selectedMemberIds.includes(m.id)),
    [allMembers, selectedMemberIds],
  )

  function toggleMember(memberId: string) {
    setSelectedMemberIds((prev) => {
      if (prev.includes(memberId)) {
        if (leaderId === memberId) {
          setLeaderId('')
        }
        return prev.filter((item) => item !== memberId)
      }
      if (prev.length >= MAX_TEAM_CAPACITY) {
        setError(`Maximum team capacity is ${MAX_TEAM_CAPACITY} members (including team leader).`)
        return prev
      }
      setError(null)
      return [...prev, memberId]
    })
  }

  function toggleAssignMember(memberId: string) {
    setAssignMemberIds((prev) => {
      if (prev.includes(memberId)) {
        return prev.filter((item) => item !== memberId)
      }
      if (prev.length >= MAX_TEAM_CAPACITY) {
        setError(`Maximum team capacity is ${MAX_TEAM_CAPACITY} members (including team leader).`)
        return prev
      }
      setError(null)
      return [...prev, memberId]
    })
  }

  function handleSelectTeamPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationErr = validateImageFile(file, 5 * 1024 * 1024)
    if (validationErr) {
      setError(validationErr)
      return
    }
    setError(null)
    setRawPhotoFile(file)
    setCropOpen(true)
  }

  async function handleSaveTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !detail || !name.trim()) return

    if (selectedMemberIds.length > MAX_TEAM_CAPACITY) {
      setError(`Teams cannot exceed ${MAX_TEAM_CAPACITY} members.`)
      return
    }
    if (leaderId && !selectedMemberIds.includes(leaderId)) {
      setError('Team leader must be an assigned member of this team.')
      return
    }

    try {
      setSaving(true)
      setError(null)
      setSuccess(null)

      let nextPhotoUrl = detail.team.photo_url ?? null
      let nextPhotoPath = detail.team.photo_path ?? null

      if (photoFile) {
        const uploaded = await uploadTeamPhoto(photoFile, detail.team.photo_path)
        nextPhotoUrl = uploaded.url
        nextPhotoPath = uploaded.path
      } else if (removeExistingPhoto) {
        await removeTeamPhotoAsset(detail.team.photo_path)
        nextPhotoUrl = null
        nextPhotoPath = null
      }

      await updateTeam(user.id, detail.team.id, {
        name,
        description,
        leader_id: leaderId || null,
        leader_responsibilities: leaderResponsibilities,
        member_ids: selectedMemberIds,
        photo_url: nextPhotoUrl,
        photo_path: nextPhotoPath,
      })
      setEditOpen(false)
      await loadData()
      setSuccess(`Updated team "${name.trim()}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team.')
    } finally {
      setSaving(false)
    }
  }

  async function handleAssignMembersSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!detail) return
    try {
      setAssigning(true)
      setError(null)
      setSuccess(null)
      await adminAssignTeamMembers(detail.team.id, assignMemberIds)
      setAssignOpen(false)
      await loadData()
      setSuccess(`Assigned ${assignMemberIds.length} member(s) to "${detail.team.name}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign team members.')
    } finally {
      setAssigning(false)
    }
  }

  async function handleToggleActive() {
    if (!user || !detail) return
    try {
      setError(null)
      setSuccess(null)
      const nextActive = !detail.team.is_active
      await setTeamActiveStatus(user.id, detail.team.id, detail.team.name, nextActive)
      await loadData()
      setSuccess(
        nextActive
          ? `Team "${detail.team.name}" is now active.`
          : `Team "${detail.team.name}" has been deactivated.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update team status.')
    }
  }

  async function handleDeleteTeam() {
    if (!user || !detail) return
    try {
      setDeleting(true)
      await deleteTeam(user.id, detail.team.id, detail.team.name)
      navigate('/teams', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete team.')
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
        <p className="text-lg font-semibold text-white">Team not found</p>
        <Link to="/teams">
          <Button variant="secondary" icon={<ArrowLeft className="w-4 h-4" />}>
            Back to Teams
          </Button>
        </Link>
      </Card>
    )
  }

  const { team, leader, members, projects } = detail
  const maxMembers = typeof team.max_members === 'number' ? team.max_members : MAX_TEAM_CAPACITY
  const availableSpaces = Math.max(0, maxMembers - members.length)
  const isFull = members.length >= maxMembers

  const leaderName = leader?.full_name || leader?.display_name || leader?.member_id
  const completedProjects = projects.filter((p) => p.status === 'completed')
  const ongoingProjects = projects.filter((p) => p.status === 'ongoing')
  const plannedProjects = projects.filter((p) => p.status === 'planned')

  const modalPreviewPhoto = removeExistingPhoto
    ? null
    : (photoPreviewUrl ?? team.photo_url ?? null)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/teams"
          className="inline-flex items-center gap-2 text-sm font-medium text-cyan-200 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Teams
        </Link>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="aqua"
              icon={<UserPlus className="w-4 h-4" />}
              onClick={() => {
                setAssignMemberIds(members.map((m) => m.profile.id))
                setError(null)
                setAssignOpen(true)
              }}
            >
              Assign Members
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => void handleToggleActive()}
            >
              {team.is_active ? 'Deactivate' : 'Activate'}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={<Edit3 className="w-4 h-4" />}
              onClick={() => setEditOpen(true)}
            >
              Manage Team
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

      {success && (
        <ToastBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
      )}

      {/* Team Overview */}
      <Card variant="iridescent">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
          <div className="flex flex-col sm:flex-row items-start gap-4 max-w-2xl">
            {team.photo_url ? (
              <img
                src={team.photo_url}
                alt={team.name}
                className="w-full sm:w-36 h-24 rounded-2xl object-cover border border-white/40 shadow-md shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 text-cyan-100 flex items-center justify-center shrink-0">
                <UsersRound className="w-6 h-6" />
              </div>
            )}
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-2xl font-bold text-white">{team.name}</h1>
                <Badge variant={team.is_active ? 'success' : 'danger'}>
                  {team.is_active ? 'Active' : 'Inactive'}
                </Badge>
              </div>
              <p className="text-sm text-slate-100 leading-relaxed">
                {team.description || 'No description provided for this team.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 shrink-0">
            <Badge
              variant={
                isFull
                  ? 'danger'
                  : members.length < TARGET_MIN_TEAM_CAPACITY
                  ? 'warning'
                  : 'success'
              }
            >
              {members.length}/{maxMembers} members •{' '}
              {isFull
                ? 'Team Full (5/5)'
                : members.length < TARGET_MIN_TEAM_CAPACITY
                ? `Under target (${members.length}/5)`
                : `${availableSpaces} space(s) left`}
            </Badge>
            <Badge variant="success">{completedProjects.length} completed</Badge>
            <Badge variant="warning">{ongoingProjects.length} ongoing</Badge>
          </div>
        </div>
      </Card>

      {/* Team Leader & Members */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card>
          <h2 className="text-lg font-semibold text-white mb-4">Team Leader</h2>
          {leader ? (
            <div className="space-y-4">
              <Link
                to={`/members/${leader.id}`}
                className="flex items-center gap-3 p-3.5 rounded-2xl glass-subcard"
              >
                <Avatar
                  name={leaderName || leader.member_id}
                  src={leader.resolved_avatar_url ?? undefined}
                  size="lg"
                  glow
                />
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">{leaderName}</p>
                  <p className="text-xs text-slate-200">
                    {leader.member_id}
                    {leader.job_title ? ` • ${leader.job_title}` : ''}
                  </p>
                </div>
              </Link>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-1">
                  Leader Responsibilities
                </h3>
                <p className="text-sm text-slate-100 leading-relaxed">
                  {team.leader_responsibilities || 'No leader responsibilities specified.'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-200">No team leader assigned yet.</p>
          )}
        </Card>

        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-semibold text-white">
              Team Members ({members.length}/{maxMembers})
            </h2>
            <span className="text-xs font-medium text-cyan-200">
              {isFull ? 'Team Full' : `${availableSpaces} space(s) available`}
            </span>
          </div>
          {members.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    {m.isLeader && <Badge variant="info">Leader</Badge>}
                  </Link>
                )
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-200">No members assigned to this team yet.</p>
          )}
        </Card>
      </div>

      {/* Team Projects */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <h2 className="text-lg font-semibold text-white flex items-center gap-2">
            <FolderKanban className="w-5 h-5 text-cyan-200" />
            Assigned Projects ({projects.length})
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <Badge variant="success">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {completedProjects.length} Completed
              </span>
            </Badge>
            <Badge variant="warning">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {ongoingProjects.length} Ongoing
              </span>
            </Badge>
            <Badge variant="info">{plannedProjects.length} Planned</Badge>
          </div>
        </div>

        {projects.length > 0 ? (
          <div className="space-y-3">
            {projects.map((project) => (
              <Link
                key={project.id}
                to={`/projects/${project.id}`}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl glass-subcard"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-white">{project.name}</h3>
                    <Badge
                      variant={
                        project.status === 'completed'
                          ? 'success'
                          : project.status === 'ongoing'
                            ? 'warning'
                            : 'info'
                      }
                    >
                      {project.status}
                    </Badge>
                  </div>
                  <p className="text-sm text-slate-200 mt-0.5 line-clamp-1">
                    {project.description || 'No description'}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="w-28 h-2 bg-white/12 rounded-full overflow-hidden border border-white/15">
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
          <p className="text-sm text-slate-200">No projects are assigned to this team yet.</p>
        )}
      </Card>

      {/* Assign Members Modal (Admin) */}
      <Modal
        isOpen={assignOpen}
        onClose={() => setAssignOpen(false)}
        title={`Assign Members — ${team.name}`}
        subtitle={`Select up to ${maxMembers} members (including team leader). Current selection: ${assignMemberIds.length}/${maxMembers}.`}
        isSubmitting={assigning}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={assigning}
              onClick={() => setAssignOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" form="team-detail-assign-form" disabled={assigning}>
              {assigning ? 'Assigning...' : 'Assign Members'}
            </Button>
          </div>
        }
      >
        <form id="team-detail-assign-form" onSubmit={handleAssignMembersSubmit} className="space-y-4">
          <div className="flex items-center justify-between text-xs font-medium text-cyan-200">
            <span>Selected: {assignMemberIds.length}/{maxMembers}</span>
            <span>
              {assignMemberIds.length >= maxMembers
                ? 'Team Full'
                : `${maxMembers - assignMemberIds.length} space(s) available`}
            </span>
          </div>
          <div className="max-h-60 overflow-y-auto border border-white/20 rounded-2xl bg-white/10 p-3 space-y-2">
            {allMembers.map((m) => {
              const checked = assignMemberIds.includes(m.id)
              const isLeader = team.leader_id === m.id
              const otherTeam = m.teams.find((t) => t.id !== team.id)
              const inactiveAddBlocked = !team.is_active && !checked
              const disabled =
                (!checked && assignMemberIds.length >= maxMembers) ||
                isLeader ||
                Boolean(otherTeam) ||
                inactiveAddBlocked
              return (
                <label
                  key={m.id}
                  className={`flex items-center justify-between gap-2.5 text-sm ${
                    disabled && !checked
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-white cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleAssignMember(m.id)}
                      className="rounded border-white/40 text-violet-500 accent-violet-400"
                    />
                    <span className="truncate">
                      {m.full_name || m.member_id}{' '}
                      <span className="text-xs text-slate-300">({m.member_id})</span>
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {otherTeam && (
                      <span className="text-[11px] text-amber-200">In {otherTeam.name}</span>
                    )}
                    {isLeader && <Badge variant="info">Leader</Badge>}
                  </span>
                </label>
              )
            })}
          </div>
          <p className="text-[11px] text-slate-200">
            The active team leader must remain a member of the team until reassigned or removed.
          </p>
        </form>
      </Modal>

      {/* Edit Team Modal (Admin) */}
      <Modal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title="Manage Team"
        subtitle="Update team details, photo, leader, and member assignments (max 5)."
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
            <Button type="submit" form="team-detail-edit-form" disabled={saving || !name.trim()}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        }
      >
        <form id="team-detail-edit-form" onSubmit={handleSaveTeam} className="space-y-4">
          <div>
            <label htmlFor="editTeamName" className="block text-sm font-medium text-slate-100 mb-1">
              Team Name *
            </label>
            <input
              id="editTeamName"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="editTeamDesc" className="block text-sm font-medium text-slate-100 mb-1">
              Description
            </label>
            <textarea
              id="editTeamDesc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div className="glass-subcard p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-100">Team Photo</span>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-white/30 bg-white/14 hover:bg-white/24 text-xs font-medium text-white cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  {modalPreviewPhoto ? 'Change Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    onChange={handleSelectTeamPhoto}
                  />
                </label>
                {modalPreviewPhoto && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setPhotoFile(null)
                      setPhotoPreviewUrl(null)
                      setRemoveExistingPhoto(true)
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
            {modalPreviewPhoto && (
              <img
                src={modalPreviewPhoto}
                alt="Team preview"
                className="w-full h-32 object-cover rounded-xl border border-white/30"
              />
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-slate-100">
                Team Members ({selectedMemberIds.length}/{maxMembers})
              </p>
              <span className="text-xs text-cyan-200">
                {Math.max(0, maxMembers - selectedMemberIds.length)} space(s) left
              </span>
            </div>
            <div className="max-h-44 overflow-y-auto border border-white/20 rounded-2xl bg-white/10 p-3 space-y-2">
              {allMembers.map((m) => {
                const checked = selectedMemberIds.includes(m.id)
                const otherTeam = m.teams.find((t) => t.id !== team.id)
                const inactiveAddBlocked = !team.is_active && !checked
                const disabled =
                  (!checked && selectedMemberIds.length >= maxMembers) ||
                  Boolean(otherTeam) ||
                  inactiveAddBlocked
                return (
                  <label
                    key={m.id}
                    className={`flex items-center justify-between gap-2.5 text-sm ${
                      disabled ? 'text-slate-400 cursor-not-allowed' : 'text-white cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleMember(m.id)}
                        className="rounded border-white/40 text-violet-500 accent-violet-400"
                      />
                      <span className="truncate">
                        {m.full_name || m.member_id}{' '}
                        <span className="text-xs text-slate-300">({m.member_id})</span>
                      </span>
                    </span>
                    {otherTeam && (
                      <span className="text-[11px] text-amber-200 shrink-0">
                        In {otherTeam.name}
                      </span>
                    )}
                  </label>
                )
              })}
            </div>
          </div>

          <div>
            <label htmlFor="editTeamLeader" className="block text-sm font-medium text-slate-100 mb-1">
              Team Leader
            </label>
            <select
              id="editTeamLeader"
              value={leaderId}
              onChange={(e) => setLeaderId(e.target.value)}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {selectedMembersForLeader.map((m) => (
                <option key={m.id} value={m.id}>
                  {(m.full_name || m.member_id)} ({m.member_id})
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-200 mt-1">
              Only assigned members of this team can be appointed as Team Leader.
            </p>
          </div>

          <div>
            <label htmlFor="editLeaderResp" className="block text-sm font-medium text-slate-100 mb-1">
              Team Leader Responsibilities
            </label>
            <textarea
              id="editLeaderResp"
              rows={2}
              value={leaderResponsibilities}
              onChange={(e) => setLeaderResponsibilities(e.target.value)}
              className="input-field resize-none"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDeleteTeam}
        title="Delete Team"
        recordLabel={team.name}
        description="This deletes the team and clears its member assignments. Assigned projects will be detached safely."
        loading={deleting}
      />

      <ImageCropModal
        isOpen={cropOpen}
        file={rawPhotoFile}
        title="Crop & Rotate Team Photo"
        shape="rect"
        aspect={16 / 9}
        maxBytes={5 * 1024 * 1024}
        outputWidth={1080}
        onCancel={() => {
          setCropOpen(false)
          setRawPhotoFile(null)
        }}
        onConfirm={(editedFile, previewUrl) => {
          setCropOpen(false)
          setRawPhotoFile(null)
          setRemoveExistingPhoto(false)
          setPhotoFile(editedFile)
          setPhotoPreviewUrl(previewUrl)
        }}
      />
    </div>
  )
}
