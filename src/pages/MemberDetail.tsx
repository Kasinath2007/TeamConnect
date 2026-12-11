import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Briefcase,
  Building2,
  Calendar,
  ExternalLink,
  FolderKanban,
  Github,
  IdCard,
  KeyRound,
  Linkedin,
  Lock,
  MapPin,
  Phone,
  Shield,
  ShieldCheck,
  UsersRound,
} from 'lucide-react'
import { Avatar, Badge, Button, Card, CopyButton, PageLoadingSkeleton, PresenceBadge, ToastBanner } from '../components/ui'
import ResetMemberPasswordModal from '../components/admin/ResetMemberPasswordModal'
import { useAuth } from '../hooks/useAuth'
import {
  fetchMemberDetail,
  fetchRoles,
  setMemberOrganizationalRoles,
  updateMemberApprovalStatus,
  type MemberDetailData,
} from '../services/teamconnect'
import type { ApprovalStatus, OrganizationalRole } from '../types/database'

const statusBadgeVariant: Record<ApprovalStatus, 'success' | 'warning' | 'danger' | 'default'> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
  suspended: 'danger',
}

export default function MemberDetail() {
  const { id } = useParams<{ id: string }>()
  const { user, role, session } = useAuth()
  const isAdmin = role === 'admin'
  const isSelf = Boolean(user?.id && id && user.id === id)
  const canViewPrivate = isAdmin || isSelf

  const [detail, setDetail] = useState<MemberDetailData | null>(null)
  const [allRoles, setAllRoles] = useState<OrganizationalRole[]>([])
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [savingRoles, setSavingRoles] = useState(false)
  const [updatingStatus, setUpdatingStatus] = useState(false)
  const [resetPasswordOpen, setResetPasswordOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const loadMember = useCallback(async () => {
    if (!id) return
    try {
      setError(null)
      const [memberData, rolesList] = await Promise.all([
        fetchMemberDetail(id, canViewPrivate, isAdmin, session?.access_token),
        isAdmin ? fetchRoles() : Promise.resolve([]),
      ])
      setDetail(memberData)
      setAllRoles(rolesList)
      if (memberData) {
        setSelectedRoleIds(memberData.roles.map((r) => r.id))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load member profile.')
    } finally {
      setLoading(false)
    }
  }, [canViewPrivate, id, isAdmin, session?.access_token])

  useEffect(() => {
    void loadMember()
  }, [loadMember])

  async function handleStatusChange(nextStatus: ApprovalStatus) {
    if (!user || !detail) return
    try {
      setUpdatingStatus(true)
      setError(null)
      setSuccessMessage(null)
      const name = detail.profile.full_name || detail.profile.member_id
      await updateMemberApprovalStatus(user.id, detail.profile.id, nextStatus, name)
      await loadMember()
      setSuccessMessage(`Account status updated to "${nextStatus}".`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.')
    } finally {
      setUpdatingStatus(false)
    }
  }

  function toggleRoleSelection(roleId: string) {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId) ? prev.filter((item) => item !== roleId) : [...prev, roleId],
    )
  }

  async function handleSaveRoles() {
    if (!user || !detail) return
    try {
      setSavingRoles(true)
      setError(null)
      setSuccessMessage(null)
      const name = detail.profile.full_name || detail.profile.member_id
      await setMemberOrganizationalRoles(user.id, detail.profile.id, selectedRoleIds, name)
      await loadMember()
      setSuccessMessage('Organizational roles updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update organizational roles.')
    } finally {
      setSavingRoles(false)
    }
  }

  if (loading) {
    return <PageLoadingSkeleton cards={3} />
  }

  if (!detail) {
    return (
      <Card className="text-center py-12 space-y-4">
        <p className="text-lg font-semibold text-white">Member profile not found</p>
        <p className="text-sm text-slate-200">
          You may not have permission to view this profile or the member does not exist.
        </p>
        <Link to="/members">
          <Button variant="secondary" icon={<ArrowLeft className="w-4 h-4" />}>
            Back to Members
          </Button>
        </Link>
      </Card>
    )
  }

  const { profile, teams, roles, projects, privateDetails, authRole } = detail
  const displayName = profile.full_name || profile.display_name || profile.member_id

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/members"
          className="inline-flex items-center gap-2 text-sm font-medium text-cyan-200 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Members
        </Link>
        {isSelf && (
          <Link to={isAdmin ? '/admin/control' : '/member'}>
            <Button size="sm" variant="aqua">
              Edit My Profile
            </Button>
          </Link>
        )}
      </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {successMessage && (
        <ToastBanner variant="success" message={successMessage} onDismiss={() => setSuccessMessage(null)} />
      )}

      {/* Profile Header */}
      <Card variant="iridescent">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start sm:items-center gap-4">
            <Avatar name={displayName} src={detail.resolvedAvatarUrl ?? undefined} size="xl" glow />
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl font-bold text-white">{displayName}</h1>
                <Badge variant="info">
                  <span className="inline-flex items-center gap-1">
                    <IdCard className="w-3.5 h-3.5" />
                    {profile.member_id}
                  </span>
                </Badge>
                <CopyButton value={profile.member_id} label="Copy Member ID" />
                <Badge variant={statusBadgeVariant[profile.approval_status]}>
                  <span className="capitalize">{profile.approval_status}</span>
                </Badge>
                {authRole && (
                  <Badge variant="default">
                    <span className="inline-flex items-center gap-1 capitalize">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {authRole} access
                    </span>
                  </Badge>
                )}
                <PresenceBadge
                  userId={profile.id}
                  isOnline={profile.is_online}
                  lastSeenAt={profile.last_seen_at}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-sm text-slate-200">
                <span className="inline-flex items-center gap-1.5">
                  <Briefcase className="w-4 h-4 text-cyan-200" />
                  {profile.job_title || 'No job title'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-cyan-200" />
                  {profile.department || 'No department'}
                </span>
              </div>
            </div>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              {profile.approval_status !== 'approved' && (
                <Button
                  size="sm"
                  disabled={updatingStatus}
                  onClick={() => void handleStatusChange('approved')}
                >
                  Approve
                </Button>
              )}
              {profile.approval_status !== 'rejected' && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={updatingStatus}
                  onClick={() => void handleStatusChange('rejected')}
                >
                  Reject
                </Button>
              )}
              {profile.approval_status !== 'suspended' && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={updatingStatus}
                  onClick={() => void handleStatusChange('suspended')}
                >
                  Suspend
                </Button>
              )}
              {!isSelf && authRole !== 'admin' && (
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<KeyRound className="w-3.5 h-3.5" />}
                  onClick={() => setResetPasswordOpen(true)}
                >
                  Reset Member Password
                </Button>
              )}
            </div>
          )}
        </div>
      </Card>

      {/* Main Details Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <h2 className="text-lg font-semibold text-white mb-3">Biography &amp; Responsibilities</h2>
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-1">
                  Biography
                </h3>
                <p className="text-sm text-slate-100 leading-relaxed">
                  {profile.bio || 'No biography provided yet.'}
                </p>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-1">
                  Responsibilities
                </h3>
                <p className="text-sm text-slate-100 leading-relaxed">
                  {profile.responsibilities || 'No individual responsibilities specified yet.'}
                </p>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-2">
                  Developer &amp; Social Profiles
                </h3>
                <div className="flex flex-wrap gap-2.5">
                  {profile.github_url ? (
                    <a
                      href={profile.github_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-medium text-white transition-colors"
                    >
                      <Github className="w-3.5 h-3.5 text-cyan-200" />
                      GitHub Profile
                      <ExternalLink className="w-3 h-3 text-slate-300" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-300">GitHub not linked</span>
                  )}
                  {profile.linkedin_url ? (
                    <a
                      href={profile.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 text-xs font-medium text-white transition-colors"
                    >
                      <Linkedin className="w-3.5 h-3.5 text-cyan-200" />
                      LinkedIn Profile
                      <ExternalLink className="w-3 h-3 text-slate-300" />
                    </a>
                  ) : (
                    <span className="text-xs text-slate-300">LinkedIn not linked</span>
                  )}
                </div>
              </div>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-2">
                  Skills
                </h3>
                {profile.skills.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {profile.skills.map((skill) => (
                      <span
                        key={skill}
                        className="px-3 py-1 rounded-full bg-white/14 text-white text-xs font-medium border border-white/25"
                      >
                        {skill}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-slate-200">No skills listed.</p>
                )}
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <Card>
              <h2 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                <UsersRound className="w-5 h-5 text-cyan-200" />
                Teams ({teams.length})
              </h2>
              {teams.length > 0 ? (
                <div className="space-y-2.5">
                  {teams.map((team) => (
                    <Link
                      key={team.id}
                      to={`/teams/${team.id}`}
                      className="block p-3 rounded-2xl glass-subcard"
                    >
                      <p className="font-medium text-white text-sm">{team.name}</p>
                      <p className="text-xs text-slate-200 line-clamp-1 mt-0.5">
                        {team.description || 'View team details'}
                      </p>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-200">Not assigned to any team.</p>
              )}
            </Card>

            <Card>
              <h2 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-cyan-200" />
                Projects ({projects.length})
              </h2>
              {projects.length > 0 ? (
                <div className="space-y-2.5">
                  {projects.map((project) => (
                    <Link
                      key={project.id}
                      to={`/projects/${project.id}`}
                      className="flex items-center justify-between gap-2 p-3 rounded-2xl glass-subcard"
                    >
                      <span className="font-medium text-white text-sm truncate">
                        {project.name}
                      </span>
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
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-200">Not assigned to any project.</p>
              )}
            </Card>
          </div>
        </div>

        {/* Right Column: Organizational Roles & Private Details */}
        <div className="space-y-6">
          <Card>
            <h2 className="text-lg font-semibold text-white mb-3 flex items-center gap-2">
              <Shield className="w-5 h-5 text-cyan-200" />
              Organizational Roles
            </h2>
            {roles.length > 0 ? (
              <div className="space-y-2 mb-4">
                {roles.map((r) => (
                  <Link
                    key={r.id}
                    to={`/roles/${r.id}`}
                    className="block p-3 rounded-2xl glass-subcard"
                  >
                    <p className="font-medium text-white text-sm">{r.name}</p>
                    {r.description && (
                      <p className="text-xs text-slate-200 mt-0.5 line-clamp-2">{r.description}</p>
                    )}
                  </Link>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-200 mb-4">No organizational role assigned.</p>
            )}

            {isAdmin && (
              <div className="pt-4 border-t border-white/15 space-y-3">
                <p className="text-xs font-semibold uppercase tracking-wider text-cyan-200">
                  Admin: Assign Organizational Roles
                </p>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {allRoles.map((orgRole) => (
                    <label
                      key={orgRole.id}
                      className="flex items-center gap-2.5 text-sm text-white cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selectedRoleIds.includes(orgRole.id)}
                        onChange={() => toggleRoleSelection(orgRole.id)}
                        className="rounded border-white/40 text-violet-500 accent-violet-400"
                      />
                      <span>{orgRole.name}</span>
                    </label>
                  ))}
                </div>
                <Button
                  size="sm"
                  className="w-full"
                  disabled={savingRoles}
                  onClick={() => void handleSaveRoles()}
                >
                  {savingRoles ? 'Saving roles...' : 'Save Role Assignments'}
                </Button>
              </div>
            )}
          </Card>

          {canViewPrivate ? (
            <Card>
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-semibold text-white flex items-center gap-2">
                  <Lock className="w-4 h-4 text-cyan-200" />
                  Private Information
                </h2>
                <Badge variant="default">Restricted</Badge>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex items-start gap-2.5">
                  <Phone className="w-4 h-4 text-cyan-200 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-300">Phone Number</p>
                    <p className="font-medium text-white">
                      {privateDetails?.phone || 'Not provided'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <Calendar className="w-4 h-4 text-cyan-200 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-300">Date of Birth</p>
                    <p className="font-medium text-white">
                      {privateDetails?.date_of_birth || 'Not provided'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-cyan-200 mt-0.5 shrink-0" />
                  <div>
                    <p className="text-xs text-slate-300">Address</p>
                    <p className="font-medium text-white">
                      {privateDetails?.address || 'Not provided'}
                    </p>
                  </div>
                </div>
              </div>
            </Card>
          ) : (
            <Card>
              <div className="flex items-center gap-2 text-sm text-slate-200">
                <Lock className="w-4 h-4 shrink-0 text-cyan-200" />
                <span>Private contact details are restricted to the member and administrators.</span>
              </div>
            </Card>
          )}
        </div>
      </div>

      <ResetMemberPasswordModal
        isOpen={resetPasswordOpen}
        onClose={() => setResetPasswordOpen(false)}
        member={
          profile
            ? {
                id: profile.id,
                member_id: profile.member_id,
                full_name: profile.full_name,
                display_name: profile.display_name,
                email: detail.email,
                auth_role: authRole ?? undefined,
              }
            : null
        }
        onSuccess={(msg) => {
          setError(null)
          setSuccessMessage(msg)
        }}
      />
    </div>
  )
}
