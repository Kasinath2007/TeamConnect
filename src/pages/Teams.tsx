import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Camera,
  CheckCircle2,
  Plus,
  Search,
  Trash2,
  UsersRound,
} from 'lucide-react'
import {
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  EmptyState,
  ImageCropModal,
  Modal,
  PageLoadingSkeleton,
  ToastBanner,
} from '../components/ui'
import { SplitReveal } from '../components/animations'
import { useAuth } from '../hooks/useAuth'
import {
  createTeam,
  fetchMemberDirectory,
  fetchTeams,
  uploadTeamPhoto,
  validateImageFile,
} from '../services/teamconnect'
import type { MemberDirectoryItem, TeamSummary } from '../types/database'

const MAX_TEAM_CAPACITY = 5
const TARGET_MIN_TEAM_CAPACITY = 4

export default function Teams() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'

  const [teams, setTeams] = useState<TeamSummary[]>([])
  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')

  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [leaderId, setLeaderId] = useState('')
  const [leaderResponsibilities, setLeaderResponsibilities] = useState('')
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([])
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [rawPhotoFile, setRawPhotoFile] = useState<File | null>(null)
  const [cropOpen, setCropOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveSuccess, setSaveSuccess] = useState(false)

  const loadData = useCallback(async () => {
    try {
      setError(null)
      const [teamList, memberList] = await Promise.all([
        fetchTeams({ includeInactive: isAdmin }),
        isAdmin ? fetchMemberDirectory({ includeAllStatuses: false }) : Promise.resolve([]),
      ])
      setTeams(teamList)
      setMembers(memberList)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load teams.')
    } finally {
      setLoading(false)
    }
  }, [isAdmin])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const filteredTeams = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return teams
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        (t.leader?.full_name ?? '').toLowerCase().includes(q),
    )
  }, [searchQuery, teams])

  const selectedMembersForLeaderDropdown = useMemo(
    () => members.filter((m) => selectedMemberIds.includes(m.id)),
    [members, selectedMemberIds],
  )

  function toggleMember(memberId: string) {
    setSelectedMemberIds((prev) => {
      if (prev.includes(memberId)) {
        if (leaderId === memberId) {
          setLeaderId('')
        }
        return prev.filter((id) => id !== memberId)
      }
      if (prev.length >= MAX_TEAM_CAPACITY) {
        setError(`Maximum team capacity is ${MAX_TEAM_CAPACITY} members (including team leader).`)
        return prev
      }
      setError(null)
      return [...prev, memberId]
    })
  }

  function resetForm() {
    setName('')
    setDescription('')
    setLeaderId('')
    setLeaderResponsibilities('')
    setSelectedMemberIds([])
    setPhotoFile(null)
    setPhotoPreviewUrl(null)
  }

  function handleSelectPhoto(event: ChangeEvent<HTMLInputElement>) {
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

  async function handleCreateTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !name.trim()) return

    if (selectedMemberIds.length > MAX_TEAM_CAPACITY) {
      setError(`Teams cannot exceed ${MAX_TEAM_CAPACITY} members.`)
      return
    }
    if (leaderId && !selectedMemberIds.includes(leaderId)) {
      setError('Team leader must be an assigned member of the team.')
      return
    }

    try {
      setSaving(true)
      setError(null)
      let photoUrl: string | null = null
      let photoPath: string | null = null

      if (photoFile) {
        const uploaded = await uploadTeamPhoto(photoFile)
        photoUrl = uploaded.url
        photoPath = uploaded.path
      }

      await createTeam(user.id, {
        name,
        description,
        leader_id: leaderId || null,
        leader_responsibilities: leaderResponsibilities,
        member_ids: selectedMemberIds,
        photo_url: photoUrl,
        photo_path: photoPath,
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
      setError(err instanceof Error ? err.message : 'Unable to create team.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <SplitReveal as="h1" className="section-title" text="Teams" />
          <p className="section-subtitle mt-1">
            Explore teams, team leaders, capacity (target: 4–5 members, max 5), and projects.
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
            Create Team
          </Button>
        )}
      </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
        <input
          type="text"
          value={searchQuery}
          aria-label="Search teams by name, description, or leader"
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search teams by name, description, or leader..."
          className="input-field pl-10"
        />
      </div>

      {loading ? (
        <PageLoadingSkeleton cards={3} />
      ) : filteredTeams.length === 0 ? (
        <Card>
          <EmptyState
            icon={<UsersRound className="w-7 h-7" />}
            title="No teams found"
            description={
              isAdmin
                ? 'Create your first team to assign a leader, members, and projects.'
                : 'No teams have been created yet.'
            }
            action={
              isAdmin ? (
                <Button icon={<Plus className="w-4 h-4" />} onClick={() => setModalOpen(true)}>
                  Create Team
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredTeams.map((team) => {
            const leaderName =
              team.leader?.full_name || team.leader?.display_name || team.leader?.member_id
            return (
              <Link key={team.id} to={`/teams/${team.id}`} className="block">
                <Card hover className="h-full flex flex-col justify-between gap-4">
                  <div>
                    {team.photo_url ? (
                      <div className="mb-3 overflow-hidden rounded-2xl border border-white/30 shadow-md h-32">
                        <img
                          src={team.photo_url}
                          alt={team.name}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ) : null}

                    <div className="flex items-start justify-between gap-3 mb-3">
                      {!team.photo_url ? (
                        <div className="w-11 h-11 bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 rounded-2xl flex items-center justify-center text-cyan-100">
                          <UsersRound className="w-5 h-5" />
                        </div>
                      ) : (
                        <Badge variant={team.is_active ? 'success' : 'danger'}>
                          {team.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      )}
                      <Badge variant="success">
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {team.completedProjectCount} completed
                        </span>
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <h3 className="text-lg font-semibold text-white truncate">{team.name}</h3>
                      {!team.photo_url && (
                        <Badge variant={team.is_active ? 'success' : 'danger'}>
                          {team.is_active ? 'Active' : 'Inactive'}
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm text-slate-200 line-clamp-2">
                      {team.description || 'No description provided.'}
                    </p>
                  </div>

                  <div className="space-y-3 pt-2">
                    {/* Colorful Capacity Progress */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-cyan-200">
                            {team.isFull
                              ? 'Team Full (5/5)'
                              : `${team.availableSpaces} space${team.availableSpaces === 1 ? '' : 's'} available`}
                          </span>
                          {team.memberCount < 4 && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-300 bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 rounded-full">
                              Under target (&lt; 4)
                            </span>
                          )}
                        </div>
                        <Badge
                          variant={
                            team.isFull
                              ? 'danger'
                              : team.memberCount < 4
                              ? 'warning'
                              : 'success'
                          }
                        >
                          {team.memberCount}/{team.max_members} members
                        </Badge>
                      </div>
                      <div className="w-full h-2 bg-white/12 rounded-full overflow-hidden border border-white/15">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            team.isFull
                              ? 'bg-gradient-to-r from-rose-400 to-pink-500 shadow-[0_0_12px_rgba(244,63,94,0.6)]'
                              : team.memberCount < 4
                              ? 'bg-gradient-to-r from-amber-400 to-orange-400 shadow-[0_0_12px_rgba(251,191,36,0.55)]'
                              : 'bg-gradient-to-r from-cyan-300 via-violet-400 to-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.55)]'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((team.memberCount / team.max_members) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/15 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <Avatar
                          name={leaderName || 'Unassigned'}
                          src={team.leader?.resolved_avatar_url ?? undefined}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-[11px] text-slate-300">Team Leader</p>
                          <p className="text-xs font-medium text-white truncate">
                            {leaderName || 'Unassigned'}
                          </p>
                        </div>
                      </div>
                      <AvatarStack
                        members={team.membersPreview.map((m) => ({
                          id: m.id,
                          name: m.name,
                          src: m.resolved_avatar_url,
                        }))}
                      />
                    </div>
                  </div>
                </Card>
              </Link>
            )
          })}
        </div>
      )}

      {/* Create Team Modal (Admin) */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create New Team"
        subtitle="Set up a team (max 20 members including leader), upload a photo, and assign members."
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
              form="create-team-form"
              disabled={saving || !name.trim()}
              loading={saving}
              loadingText="Creating..."
              success={saveSuccess}
              successText="Created!"
            >
              Create Team
            </Button>
          </div>
        }
      >
        <form id="create-team-form" onSubmit={handleCreateTeam} className="space-y-4">
          <div>
            <label htmlFor="teamName" className="block text-sm font-medium text-slate-100 mb-1">
              Team Name *
            </label>
            <input
              id="teamName"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Engineering"
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="teamDesc" className="block text-sm font-medium text-slate-100 mb-1">
              Description
            </label>
            <textarea
              id="teamDesc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Core product engineering and architecture..."
              className="input-field resize-none"
            />
          </div>

          {/* Team Photo Upload with Crop & Rotation */}
          <div className="glass-subcard p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-100">Team Photo (Optional)</span>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-white/30 bg-white/14 hover:bg-white/24 text-xs font-medium text-white cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  {photoPreviewUrl ? 'Change Photo' : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    onChange={handleSelectPhoto}
                  />
                </label>
                {photoPreviewUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setPhotoFile(null)
                      setPhotoPreviewUrl(null)
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
            {photoPreviewUrl && (
              <img
                src={photoPreviewUrl}
                alt="Team preview"
                className="w-full h-32 object-cover rounded-xl border border-white/30"
              />
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <p className="text-sm font-medium text-slate-100">
                Assign Team Members ({selectedMemberIds.length}/{MAX_TEAM_CAPACITY})
              </p>
              <span className="text-xs text-cyan-200 tabular-nums">
                {MAX_TEAM_CAPACITY - selectedMemberIds.length} space(s) left
              </span>
            </div>
            {selectedMemberIds.length < TARGET_MIN_TEAM_CAPACITY && (
              <p className="text-xs text-amber-300 mb-2">
                Advisory: Target minimum is 4 members (teams can remain temporarily below 4 during assignment).
              </p>
            )}
            <div className="max-h-40 overflow-y-auto border border-white/20 rounded-2xl bg-white/10 p-3 space-y-2">
              {members.length === 0 ? (
                <p className="text-xs text-slate-300">No approved members available.</p>
              ) : (
                members.map((m) => {
                  const checked = selectedMemberIds.includes(m.id)
                  const existingTeam = m.teams[0]
                  const disabled =
                    (!checked && selectedMemberIds.length >= MAX_TEAM_CAPACITY) ||
                    Boolean(existingTeam)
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
                          className="rounded border-white/40 text-violet-500 focus:ring-cyan-300 accent-violet-400"
                        />
                        <span className="truncate">
                          {m.full_name || m.member_id}{' '}
                          <span className="text-xs text-slate-300">({m.member_id})</span>
                        </span>
                      </span>
                      {existingTeam && (
                        <span className="text-[11px] text-amber-200 shrink-0">
                          In {existingTeam.name}
                        </span>
                      )}
                    </label>
                  )
                })
              )}
            </div>
          </div>

          <div>
            <label htmlFor="teamLeader" className="block text-sm font-medium text-slate-100 mb-1">
              Team Leader
            </label>
            <select
              id="teamLeader"
              value={leaderId}
              onChange={(e) => setLeaderId(e.target.value)}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {selectedMembersForLeaderDropdown.map((m) => (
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
            <label htmlFor="leaderResp" className="block text-sm font-medium text-slate-100 mb-1">
              Team Leader Responsibilities
            </label>
            <textarea
              id="leaderResp"
              rows={2}
              value={leaderResponsibilities}
              onChange={(e) => setLeaderResponsibilities(e.target.value)}
              placeholder="Lead sprint planning, mentor members, review deliverables..."
              className="input-field resize-none"
            />
          </div>
        </form>
      </Modal>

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
          setPhotoFile(editedFile)
          setPhotoPreviewUrl(previewUrl)
        }}
      />
    </div>
  )
}
