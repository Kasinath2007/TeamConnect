import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FolderKanban,
  IdCard,
  KeyRound,
  Pencil,
  Shield,
  Trash2,
  UserCheck,
  Users,
  UsersRound,
} from 'lucide-react'
import {
  Avatar,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  CopyButton,
  ImageCropModal,
  Modal,
  PageLoadingSkeleton,
  PasswordStrengthMeter,
  PresenceBadge,
  StatsCard,
  ToastBanner,
} from '../components/ui'
import { SplitReveal, LayeredParallax } from '../components/animations'
import GroupChatPanel from '../components/chat/GroupChatPanel'
import { useAuth } from '../hooks/useAuth'
import { isValidGitHubUrl, isValidLinkedInUrl } from '../utils/validation'
import {
  fetchDashboardData,
  fetchMemberDetail,
  fetchPublicAvailableTeams,
  fetchTeamDetail,
  memberJoinTeam,
  removeMemberAvatar,
  updateOwnSocialLinks,
  updatePermittedProfile,
  uploadMemberAvatar,
  upsertPrivateDetails,
  validateImageFile,
  type DashboardData,
  type MemberDetailData,
  type TeamDetailData,
} from '../services/teamconnect'
import type { PublicTeamOption } from '../types/database'
import { getUserDisplayName } from '../types/auth'

export default function MemberDashboard() {
  const { user, profile, avatarUrl, refreshProfile, updatePassword } = useAuth()

  const [dashboard, setDashboard] = useState<DashboardData | null>(null)
  const [memberDetail, setMemberDetail] = useState<MemberDetailData | null>(null)
  const [primaryTeamDetail, setPrimaryTeamDetail] = useState<TeamDetailData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [socialGithub, setSocialGithub] = useState('')
  const [socialLinkedin, setSocialLinkedin] = useState('')
  const [savingSocial, setSavingSocial] = useState(false)
  const [success, setSuccess] = useState<string | null>(null)

  // Profile edit modal
  const [editOpen, setEditOpen] = useState(false)
  const [fullName, setFullName] = useState('')
  const [displayNameInput, setDisplayNameInput] = useState('')
  const [department, setDepartment] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [skillsInput, setSkillsInput] = useState('')
  const [responsibilities, setResponsibilities] = useState('')
  const [bio, setBio] = useState('')
  const [phone, setPhone] = useState('')
  const [dob, setDob] = useState('')
  const [address, setAddress] = useState('')
  const [whatsappOptIn, setWhatsappOptIn] = useState(false)
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileSuccess, setProfileSuccess] = useState(false)

  // Photo upload, crop editor & preview
  const [rawPhotoFile, setRawPhotoFile] = useState<File | null>(null)
  const [cropOpen, setCropOpen] = useState(false)
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [savingPhoto, setSavingPhoto] = useState(false)
  const [confirmRemovePhoto, setConfirmRemovePhoto] = useState(false)

  // Available teams for member self-selection when not yet in a team
  const [availableTeams, setAvailableTeams] = useState<PublicTeamOption[]>([])
  const [joiningTeamId, setJoiningTeamId] = useState<string | null>(null)

  // Password change modal
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [passwordSuccess, setPasswordSuccess] = useState(false)

  const displayName =
    profile?.full_name?.trim() ||
    profile?.display_name?.trim() ||
    getUserDisplayName(user?.email, user?.user_metadata?.full_name)

  const loadData = useCallback(async () => {
    if (!user) {
      setLoading(false)
      return
    }
    try {
      setError(null)
      const [dashData, detailData, teamOptions] = await Promise.all([
        fetchDashboardData(false),
        fetchMemberDetail(user.id, true, false),
        fetchPublicAvailableTeams().catch(() => [] as PublicTeamOption[]),
      ])
      setDashboard(dashData)
      setMemberDetail(detailData)
      setAvailableTeams(teamOptions)

      if (detailData) {
        setFullName(detailData.profile.full_name ?? '')
        setDisplayNameInput(detailData.profile.display_name ?? '')
        setDepartment(detailData.profile.department ?? '')
        setJobTitle(detailData.profile.job_title ?? '')
        setSkillsInput((detailData.profile.skills ?? []).join(', '))
        setResponsibilities(detailData.profile.responsibilities ?? '')
        setBio(detailData.profile.bio ?? '')
        setPhone(detailData.privateDetails?.phone ?? '')
        setDob(detailData.privateDetails?.date_of_birth ?? '')
        setAddress(detailData.privateDetails?.address ?? '')
        setWhatsappOptIn(Boolean(detailData.profile.whatsapp_opt_in))
      }

      if (detailData && detailData.teams.length > 0) {
        const teamData = await fetchTeamDetail(detailData.teams[0].id)
        setPrimaryTeamDetail(teamData)
      } else {
        setPrimaryTeamDetail(null)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard.')
    } finally {
      setLoading(false)
    }
  }, [user])

  useEffect(() => {
    void loadData()
  }, [loadData])

  function handleSelectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationErr = validateImageFile(file, 2 * 1024 * 1024)
    if (validationErr) {
      setError(validationErr)
      return
    }
    setError(null)
    setRawPhotoFile(file)
    setCropOpen(true)
  }

  function handleCropConfirmed(editedFile: File, previewUrl: string) {
    setCropOpen(false)
    setRawPhotoFile(null)
    setPhotoFile(editedFile)
    setPhotoPreviewUrl(previewUrl)
  }

  async function handleJoinTeam(teamId: string) {
    try {
      setJoiningTeamId(teamId)
      setError(null)
      setSuccess(null)
      const res = await memberJoinTeam(teamId)
      await loadData()
      setSuccess(`You have joined team "${res.team_name}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to join selected team.')
      await loadData()
    } finally {
      setJoiningTeamId(null)
    }
  }

  async function handleSavePhoto() {
    if (!user || !photoFile) return
    try {
      setSavingPhoto(true)
      setError(null)
      setSuccess(null)
      await uploadMemberAvatar(user.id, photoFile, profile?.avatar_url)
      setPhotoFile(null)
      setPhotoPreviewUrl(null)
      await refreshProfile()
      await loadData()
      setSuccess('Profile photo updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to upload profile photo.')
    } finally {
      setSavingPhoto(false)
    }
  }

  async function handleRemovePhoto() {
    if (!user) return
    try {
      setSavingPhoto(true)
      setError(null)
      setSuccess(null)
      await removeMemberAvatar(user.id, profile?.avatar_url)
      setConfirmRemovePhoto(false)
      await refreshProfile()
      await loadData()
      setSuccess('Profile photo removed.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove profile photo.')
    } finally {
      setSavingPhoto(false)
    }
  }

  async function handleSaveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !fullName.trim()) return

    try {
      setSavingProfile(true)
      setError(null)
      setSuccess(null)
      const skills = skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

      await Promise.all([
        updatePermittedProfile(user.id, {
          full_name: fullName,
          display_name: displayNameInput || null,
          department: department || null,
          job_title: jobTitle || null,
          skills,
          bio: bio || null,
          responsibilities: responsibilities || null,
          whatsapp_opt_in: whatsappOptIn,
        }),
        upsertPrivateDetails(user.id, {
          phone: phone || null,
          date_of_birth: dob || null,
          address: address || null,
        }),
      ])

      await refreshProfile()
      await loadData()
      setProfileSuccess(true)
      setTimeout(() => {
        setProfileSuccess(false)
        setEditOpen(false)
      }, 700)
      setSuccess('Your profile information has been updated.')
    } catch (err) {
      setProfileSuccess(false)
      setError(err instanceof Error ? err.message : 'Unable to save profile changes.')
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleChangePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    if (newPassword.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setSavingPassword(true)
    const res = await updatePassword(newPassword)
    setSavingPassword(false)

    if (res.error) {
      setPasswordSuccess(false)
      setError(res.error)
      return
    }

    setPasswordSuccess(true)
    setTimeout(() => {
      setPasswordSuccess(false)
      setNewPassword('')
      setConfirmPassword('')
      setPasswordOpen(false)
    }, 700)
    setSuccess('Your password has been updated.')
  }

  async function handleSaveMissingSocialLinks(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user?.id) return
    setError(null)
    if (!isValidGitHubUrl(socialGithub)) {
      setError('Please enter a valid GitHub profile URL (e.g., https://github.com/username).')
      return
    }
    if (!isValidLinkedInUrl(socialLinkedin)) {
      setError('Please enter a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username).')
      return
    }
    try {
      setSavingSocial(true)
      await updateOwnSocialLinks(user.id, socialGithub, socialLinkedin)
      await refreshProfile()
      await loadData()
      setSuccess('GitHub and LinkedIn profile links saved.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save social profile links.')
    } finally {
      setSavingSocial(false)
    }
  }

  if (loading) {
    return <PageLoadingSkeleton cards={4} />
  }

  const stats = dashboard?.stats ?? {
    totalApprovedMembers: 0,
    totalTeams: 0,
    completedProjects: 0,
    ongoingProjects: 0,
  }

  const myTeams = memberDetail?.teams ?? []
  const myRoles = memberDetail?.roles ?? []
  const myProjects = memberDetail?.projects ?? []
  const activeAvatar = photoPreviewUrl ?? avatarUrl ?? memberDetail?.resolvedAvatarUrl ?? undefined

  return (
    <div className="space-y-6 lg:space-y-8">
      {/* Header with Layered Parallax */}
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
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 p-1">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <SplitReveal as="h1" className="section-title" text="Member Dashboard" />
              <Badge variant="default">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5" />
                  Member
                </span>
              </Badge>
              {profile?.member_id && <Badge variant="info">{profile.member_id}</Badge>}
              <PresenceBadge
                userId={profile?.id}
                isOnline={profile?.is_online}
                lastSeenAt={profile?.last_seen_at}
              />
            </div>
            <p className="section-subtitle mt-1.5 max-w-2xl">
              Welcome back, {displayName}. Manage your personal profile, view your team and projects, and chat with your colleagues.
            </p>
          </div>

          <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0 w-full sm:w-48">
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-center"
              icon={<Pencil className="w-4 h-4" />}
              onClick={() => setEditOpen(true)}
            >
              Edit My Details
            </Button>
            <Button
              variant="secondary"
              size="sm"
              className="w-full justify-center"
              icon={<KeyRound className="w-4 h-4" />}
              onClick={() => setPasswordOpen(true)}
            >
              Change Password
            </Button>
          </div>
        </div>
      </LayeredParallax>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {success && (
        <ToastBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
      )}

      {(!profile?.github_url || !profile?.linkedin_url) && (
        <Card variant="iridescent">
          <form onSubmit={handleSaveMissingSocialLinks} className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Complete Your Profile: GitHub &amp; LinkedIn Required
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 mt-1">
                Please add your GitHub and LinkedIn profile URLs to complete your Team Connect member profile.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="url"
                required
                value={socialGithub || profile?.github_url || ''}
                onChange={(e) => setSocialGithub(e.target.value)}
                placeholder="https://github.com/username"
                className="input-field"
              />
              <input
                type="url"
                required
                value={socialLinkedin || profile?.linkedin_url || ''}
                onChange={(e) => setSocialLinkedin(e.target.value)}
                placeholder="https://www.linkedin.com/in/username"
                className="input-field"
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" size="sm" disabled={savingSocial}>
                {savingSocial ? 'Saving...' : 'Save Social Profiles'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Dynamic Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatsCard
          icon={<Users className="w-5 h-5" />}
          label="Approved Members"
          value={stats.totalApprovedMembers}
          accent="violet"
        />
        <StatsCard
          icon={<UsersRound className="w-5 h-5" />}
          label="My Teams / Total"
          value={`${myTeams.length} / ${stats.totalTeams}`}
          accent="cyan"
        />
        <StatsCard
          icon={<FolderKanban className="w-5 h-5" />}
          label="My Assigned Projects"
          value={myProjects.length}
          accent="pink"
        />
        <StatsCard
          icon={<CheckCircle2 className="w-5 h-5" />}
          label="Completed / Ongoing"
          value={`${stats.completedProjects} / ${stats.ongoingProjects}`}
          accent="blue"
        />
      </div>

      {/* Member Identity & Photo Upload + Account Info */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card variant="iridescent" className="lg:col-span-2 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Avatar name={displayName} src={activeAvatar} size="xl" status="online" glow />
              <div>
                <h2 className="text-xl font-bold text-white">{displayName}</h2>
                <p className="text-sm text-slate-200">
                  {[profile?.job_title, profile?.department].filter(Boolean).join(' • ') ||
                    'Team Member'}
                </p>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  <Badge variant="info">
                    <span className="inline-flex items-center gap-1">
                      <IdCard className="w-3.5 h-3.5" />
                      {profile?.member_id ?? 'N/A'}
                    </span>
                  </Badge>
                  {profile?.member_id && (
                    <CopyButton value={profile.member_id} label="Copy Member ID" />
                  )}
                  <Badge variant="success">{profile?.approval_status ?? 'approved'}</Badge>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="tc-ui-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/30 bg-white/15 hover:bg-white/25 text-xs font-medium text-white cursor-pointer transition-colors shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] focus-within:ring-2 focus-within:ring-cyan-300">
                <Camera className="w-4 h-4" />
                {photoFile ? 'Change Selected' : 'Upload Photo'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  onChange={handleSelectPhoto}
                />
              </label>

              {photoFile && (
                <Button size="sm" disabled={savingPhoto} onClick={() => void handleSavePhoto()}>
                  {savingPhoto ? 'Saving...' : 'Save Photo'}
                </Button>
              )}

              {profile?.avatar_url && !photoFile && (
                <Button
                  size="sm"
                  variant="danger"
                  icon={<Trash2 className="w-3.5 h-3.5" />}
                  onClick={() => setConfirmRemovePhoto(true)}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>

          {photoPreviewUrl && (
            <div className="p-3 rounded-2xl glass-subcard flex items-center justify-between gap-3 text-xs text-slate-100">
              <span>Previewing new profile photo. Click &quot;Save Photo&quot; to upload.</span>
              <button
                type="button"
                className="font-semibold text-cyan-200 hover:text-white underline"
                onClick={() => {
                  setPhotoFile(null)
                  setPhotoPreviewUrl(null)
                }}
              >
                Cancel
              </button>
            </div>
          )}

          {profile?.bio && (
            <p className="text-sm text-slate-100 leading-relaxed">{profile.bio}</p>
          )}

          {profile?.skills && profile.skills.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {profile.skills.map((skill) => (
                <span
                  key={skill}
                  className="px-3 py-1 rounded-full bg-white/15 border border-sky-400/35 text-white text-xs font-medium"
                >
                  {skill}
                </span>
              ))}
            </div>
          )}

          <div className="pt-4 border-t border-sky-400/35 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div>
              <p className="text-slate-300">Account Email</p>
              <p className="font-medium text-white truncate">{user?.email}</p>
            </div>
            <div>
              <p className="text-slate-300">Custom Member ID</p>
              <p className="font-medium text-white">{profile?.member_id}</p>
            </div>
            <div>
              <p className="text-slate-300">Account Access</p>
              <p className="font-medium text-white">Member (Protected)</p>
            </div>
            <div>
              <p className="text-slate-300">WhatsApp Alerts</p>
              <p className="font-medium">
                {profile?.whatsapp_opt_in ? (
                  <span className="text-emerald-300 flex items-center gap-1 font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span> Opted In
                  </span>
                ) : (
                  <span className="text-slate-300">Disabled</span>
                )}
              </p>
            </div>
          </div>
        </Card>

        {/* Organizational Roles */}
        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white">Organizational Role</h2>
            <Link to="/roles" className="text-sm text-cyan-200 hover:text-white transition-colors">
              All roles
            </Link>
          </div>
          {myRoles.length > 0 ? (
            <div className="space-y-3">
              {myRoles.map((r) => (
                <Link
                  key={r.id}
                  to={`/roles/${r.id}`}
                  className="block p-3.5 rounded-2xl glass-subcard"
                >
                  <div className="flex items-center gap-2 font-medium text-white">
                    <Shield className="w-4 h-4 text-cyan-200" />
                    {r.name}
                  </div>
                  {r.description && (
                    <p className="text-xs text-slate-200 mt-1 line-clamp-2">{r.description}</p>
                  )}
                </Link>
              ))}
            </div>
          ) : (
            <p className="text-sm text-slate-200">No organizational role assigned yet.</p>
          )}
        </Card>
      </div>

      {/* Assigned Team & Leader + Assigned Projects */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3 min-w-0">
              {primaryTeamDetail?.team.photo_url && (
                <img
                  src={primaryTeamDetail.team.photo_url}
                  alt={primaryTeamDetail.team.name}
                  className="w-11 h-11 rounded-2xl object-cover border border-white/40 shadow-sm shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-semibold text-white truncate">
                    {primaryTeamDetail ? `Team: ${primaryTeamDetail.team.name}` : 'Select a Team'}
                  </h2>
                  {primaryTeamDetail && (
                    <Badge variant="info">
                      {primaryTeamDetail.members.length}/{primaryTeamDetail.team.max_members ?? 20}
                    </Badge>
                  )}
                  {primaryTeamDetail && !primaryTeamDetail.team.is_active && (
                    <Badge variant="danger">Inactive</Badge>
                  )}
                </div>
                {primaryTeamDetail?.leader && (
                  <p className="text-xs text-slate-200 mt-0.5">
                    Team Leader:{' '}
                    <strong className="text-white">
                      {primaryTeamDetail.leader.full_name || primaryTeamDetail.leader.member_id}
                    </strong>
                  </p>
                )}
              </div>
            </div>
            <Link
              to={primaryTeamDetail ? `/teams/${primaryTeamDetail.team.id}` : '/teams'}
              className="text-sm text-cyan-200 hover:text-white flex items-center gap-1 shrink-0 transition-colors"
            >
              {primaryTeamDetail ? 'View team' : 'All teams'} <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {primaryTeamDetail && primaryTeamDetail.members.length > 0 ? (
            <div className="space-y-2.5">
              {primaryTeamDetail.members.map((m) => {
                const mName = m.profile.full_name || m.profile.display_name || m.profile.member_id
                return (
                  <Link
                    key={m.profile.id}
                    to={`/members/${m.profile.id}`}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-2xl glass-subcard"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar
                        name={mName}
                        src={m.profile.resolved_avatar_url ?? undefined}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white truncate">{mName}</p>
                        <p className="text-xs text-slate-200">
                          {m.profile.member_id}
                          {m.roles.length > 0 ? ` • ${m.roles.map((r) => r.name).join(', ')}` : ''}
                        </p>
                      </div>
                    </div>
                    {m.isLeader && <Badge variant="info">Team Leader</Badge>}
                  </Link>
                )
              })}
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-slate-200">
                You are not assigned to a team yet. Choose an available team below (up to 20 members per team):
              </p>
              {availableTeams.length === 0 ? (
                <p className="text-xs text-slate-300 py-2">
                  No teams have been created yet. An administrator can create teams and assign members.
                </p>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {availableTeams.map((team) => (
                    <div
                      key={team.id}
                      className="glass-subcard p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {team.photo_url ? (
                          <img
                            src={team.photo_url}
                            alt={team.name}
                            className="w-11 h-11 rounded-xl object-cover border border-white/35 shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-xl bg-white/12 border border-white/25 text-cyan-200 flex items-center justify-center shrink-0">
                            <UsersRound className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-white truncate">
                              {team.name}
                            </p>
                            <Badge
                              variant={
                                team.is_full
                                  ? 'danger'
                                  : team.member_count < 4
                                  ? 'warning'
                                  : 'success'
                              }
                            >
                              {team.member_count}/{team.max_members} members
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-200 line-clamp-1 mt-0.5">
                            {team.description || 'No description'}
                          </p>
                          <p className="text-[11px] font-medium text-cyan-200 mt-0.5">
                            {team.is_full
                              ? 'Team Full (5/5)'
                              : team.member_count < 4
                              ? `Under target (${team.member_count}/5 members, min 4 recommended)`
                              : `${team.available_spaces} space${team.available_spaces === 1 ? '' : 's'} available`}
                          </p>
                        </div>
                      </div>

                      <Button
                        size="sm"
                        disabled={team.is_full || joiningTeamId === team.id}
                        onClick={() => void handleJoinTeam(team.id)}
                      >
                        {team.is_full
                          ? 'Team Full'
                          : joiningTeamId === team.id
                            ? 'Joining...'
                            : 'Join Team'}
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-white">Assigned Projects</h2>
            <Link
              to="/projects"
              className="text-sm text-cyan-200 hover:text-white flex items-center gap-1 transition-colors"
            >
              All projects <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
          {myProjects.length > 0 ? (
            <div className="space-y-3">
              {myProjects.map((project) => (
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
            <p className="text-sm text-slate-200 py-4">No projects assigned to you yet.</p>
          )}
        </Card>
      </div>

      {/* Embedded All Members Group Chat */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-white">Group Chat</h2>
          <Link to="/chat" className="text-sm text-cyan-200 hover:text-white transition-colors">
            Open full chat →
          </Link>
        </div>
        <GroupChatPanel compact />
      </div>

      {/* Edit Permitted Personal Details Modal */}
      <Modal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Personal Details"
        subtitle="Member ID, approval status, and authentication permissions are protected and cannot be changed here."
        maxWidth="xl"
        isSubmitting={savingProfile}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={savingProfile}
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="member-edit-profile-form"
              disabled={savingProfile}
              loading={savingProfile}
              loadingText="Saving..."
              success={profileSuccess}
              successText="Saved!"
            >
              Save Changes
            </Button>
          </div>
        }
      >
        <form id="member-edit-profile-form" onSubmit={handleSaveProfile} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Display Name</label>
              <input
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Department</label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Job Title</label>
              <input
                type="text"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">
              Skills (comma-separated)
            </label>
            <input
              type="text"
              value={skillsInput}
              onChange={(e) => setSkillsInput(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">
              Responsibilities
            </label>
            <textarea
              rows={2}
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Biography</label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div className="pt-3 border-t border-white/15 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-200">
              Private Contact Information (Visible only to you &amp; admins)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-100 mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="input-field"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-100 mb-1">
                  Date of Birth
                </label>
                <input
                  type="date"
                  value={dob}
                  onChange={(e) => setDob(e.target.value)}
                  className="input-field"
                />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-white/15 space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-200">
              Notification Preferences
            </p>
            <div className="p-3.5 rounded-2xl bg-white/[0.06] border border-white/15">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  className="mt-1 h-4 w-4 rounded border-white/20 bg-white/10 text-cyan-500 focus:ring-cyan-400 focus:ring-offset-0 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-sm font-medium text-slate-100">
                    I agree to receive Team Connect event and meeting notifications on WhatsApp.
                  </span>
                  <p className="text-xs text-slate-300">
                    Requires a valid phone number in your contact information above. Standard carrier rates may apply.
                  </p>
                </div>
              </label>
            </div>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        isOpen={passwordOpen}
        onClose={() => {
          setPasswordOpen(false)
          setShowPassword(false)
        }}
        title="Change Password"
        subtitle="Update your account password securely via Supabase Auth."
        maxWidth="md"
        isSubmitting={savingPassword}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={savingPassword}
              onClick={() => {
                setPasswordOpen(false)
                setShowPassword(false)
              }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="member-change-password-form"
              disabled={
                savingPassword ||
                newPassword.length < 6 ||
                newPassword !== confirmPassword
              }
              loading={savingPassword}
              loadingText="Updating..."
              success={passwordSuccess}
              successText="Updated!"
            >
              Update Password
            </Button>
          </div>
        }
      >
        <form id="member-change-password-form" onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label htmlFor="memberNewPw" className="block text-sm font-medium text-slate-100 mb-1">
              New Password
            </label>
            <div className="relative">
              <input
                id="memberNewPw"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={6}
                required
                disabled={savingPassword}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="input-field pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <PasswordStrengthMeter password={newPassword} />
          </div>
          <div>
            <label htmlFor="memberConfirmPw" className="block text-sm font-medium text-slate-100 mb-1">
              Confirm New Password
            </label>
            <input
              id="memberConfirmPw"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              minLength={6}
              required
              disabled={savingPassword}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="input-field"
            />
          </div>
          {confirmPassword && newPassword !== confirmPassword && (
            <p role="status" className="text-xs text-rose-200 font-medium">
              Passwords do not match yet.
            </p>
          )}
        </form>
      </Modal>

      {/* Remove Photo Confirmation */}
      <ConfirmDialog
        isOpen={confirmRemovePhoto}
        onClose={() => setConfirmRemovePhoto(false)}
        onConfirm={handleRemovePhoto}
        title="Remove Profile Photo"
        recordLabel={displayName}
        description="Your profile photo will be removed from private storage."
        confirmLabel="Remove Photo"
        loading={savingPhoto}
      />

      {/* Profile Photo Crop & Rotation Editor */}
      <ImageCropModal
        isOpen={cropOpen}
        file={rawPhotoFile}
        title="Crop & Rotate Profile Photo"
        shape="round"
        aspect={1}
        maxBytes={2 * 1024 * 1024}
        outputWidth={512}
        onCancel={() => {
          setCropOpen(false)
          setRawPhotoFile(null)
        }}
        onConfirm={handleCropConfirmed}
      />
    </div>
  )
}
