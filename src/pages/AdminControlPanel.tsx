import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  Archive,
  Bell,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Edit3,
  Eye,
  EyeOff,
  FolderKanban,
  History,
  Image as ImageIcon,
  KeyRound,
  MessageSquare,
  Plus,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  UsersRound,
  X,
} from 'lucide-react'
import {
  Avatar,
  AvatarStack,
  Badge,
  BrandLogo,
  Button,
  Card,
  ConfirmDialog,
  ImageCropModal,
  LoginDisplayPhotoFrame,
  Modal,
  PageLoadingSkeleton,
  PresenceBadge,
  ToastBanner,
} from '../components/ui'
import GroupChatPanel from '../components/chat/GroupChatPanel'
import ChatBackupModal from '../components/chat/ChatBackupModal'
import LoginHistorySection from '../components/admin/LoginHistorySection'
import ActivityHistorySection from '../components/admin/ActivityHistorySection'
import ResetMemberPasswordModal, {
  type PasswordResetTarget,
} from '../components/admin/ResetMemberPasswordModal'
import { isValidGitHubUrl, isValidLinkedInUrl } from '../utils/validation'
import { useAuth } from '../hooks/useAuth'
import { useBranding } from '../hooks/useBranding'
import { useSlidingIndicator } from '../hooks/useSlidingIndicator'
import {
  adminAssignTeamMembers,
  adminCreateMember,
  adminDeleteMember,
  adminUpdateMember,
  createOrganizationalRole,
  createProject,
  createTeam,
  deleteOrganizationalRole,
  deleteProject,
  deleteTeam,
  fetchLoginAppearance,
  fetchMemberDirectory,
  fetchProjects,
  fetchRoles,
  fetchTeams,
  fetchWhatsAppCancellationSetting,
  removeLoginAppearanceImage,
  removeMemberAvatar,
  removeTeamPhotoAsset,
  removeWebsiteBrandingLogo,
  saveWebsiteBrandingLogo,
  setRoleAssignedMembers,
  setTeamActiveStatus,
  updateMemberApprovalStatus,
  updateOrganizationalRole,
  updateProject,
  updateTeam,
  updateTeamLeader,
  updateWebsiteBrandingSize,
  updateWhatsAppCancellationSetting,
  uploadLoginAppearanceImage,
  uploadMemberAvatar,
  uploadTeamPhoto,
  validateImageFile,
} from '../services/teamconnect'
import type {
  ApprovalStatus,
  LoginAppearanceSetting,
  MemberDirectoryItem,
  ProjectStatus,
  ProjectSummary,
  RoleSummary,
  TeamSummary,
  WhatsAppCancellationSetting,
} from '../types/database'

type ControlTab =
  | 'members'
  | 'teams'
  | 'projects'
  | 'leaders'
  | 'roles'
  | 'photos'
  | 'branding'
  | 'appearance'
  | 'moderation'
  | 'private-audit'
  | 'login-history'
  | 'activity-history'

const MAX_TEAM_CAPACITY = 5
const TARGET_MIN_TEAM_CAPACITY = 4
const MAX_WORKSPACE_CAPACITY = 20

const statusBadgeVariant: Record<ApprovalStatus, 'success' | 'warning' | 'danger' | 'default'> = {
  approved: 'success',
  pending: 'warning',
  rejected: 'danger',
  suspended: 'danger',
}

const statusLabelMap: Record<ApprovalStatus, string> = {
  approved: 'Approved',
  pending: 'Pending',
  rejected: 'Rejected',
  suspended: 'Suspended',
}

const projectStatusVariant: Record<ProjectStatus, 'info' | 'warning' | 'success' | 'danger'> = {
  planned: 'info',
  ongoing: 'warning',
  completed: 'success',
  on_hold: 'danger',
}

const projectStatusLabel: Record<ProjectStatus, string> = {
  planned: 'Planned',
  ongoing: 'Ongoing',
  completed: 'Completed',
  on_hold: 'On Hold',
}

const MEMBER_ID_REGEX = /^TC[0-9]{3}$/

type CropTask =
  | { kind: 'member_avatar'; member: MemberDirectoryItem; file: File }
  | { kind: 'team_photo'; file: File }
  | { kind: 'login_photo'; file: File }
  | { kind: 'branding_logo'; file: File }

export default function AdminControlPanel() {
  const { user, session, updatePassword } = useAuth()
  const { branding, setBranding } = useBranding()
  const accessToken = session?.access_token ?? ''

  const [activeTab, setActiveTab] = useState<ControlTab>('members')
  const [members, setMembers] = useState<MemberDirectoryItem[]>([])
  const [teams, setTeams] = useState<TeamSummary[]>([])
  const [projects, setProjects] = useState<ProjectSummary[]>([])
  const [roles, setRoles] = useState<RoleSummary[]>([])
  const [appearance, setAppearance] = useState<LoginAppearanceSetting>({
    display_image_url: null,
    display_image_path: null,
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  // Members filters
  const [memberSearch, setMemberSearch] = useState('')
  const [memberStatusFilter, setMemberStatusFilter] = useState<string>('all')
  const [memberSort, setMemberSort] = useState<'asc' | 'desc'>('asc')

  // Member create/edit modal
  const [memberModalOpen, setMemberModalOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<MemberDirectoryItem | null>(null)
  const [mMemberId, setMMemberId] = useState('')
  const [mEmail, setMEmail] = useState('')
  const [mPassword, setMPassword] = useState('')
  const [mFullName, setMFullName] = useState('')
  const [mDisplayName, setMDisplayName] = useState('')
  const [mDepartment, setMDepartment] = useState('')
  const [mJobTitle, setMJobTitle] = useState('')
  const [mSkills, setMSkills] = useState('')
  const [mBio, setMBio] = useState('')
  const [mResponsibilities, setMResponsibilities] = useState('')
  const [mGithubUrl, setMGithubUrl] = useState('')
  const [mLinkedinUrl, setMLinkedinUrl] = useState('')
  const [mTeamIds, setMTeamIds] = useState<string[]>([])
  const [mRoleIds, setMRoleIds] = useState<string[]>([])
  const [mProjectIds, setMProjectIds] = useState<string[]>([])
  const [savingMember, setSavingMember] = useState(false)
  const [memberSuccess, setMemberSuccess] = useState(false)

  // Team modal
  const [teamModalOpen, setTeamModalOpen] = useState(false)
  const [editingTeam, setEditingTeam] = useState<TeamSummary | null>(null)
  const [tName, setTName] = useState('')
  const [tDesc, setTDesc] = useState('')
  const [tLeaderId, setTLeaderId] = useState('')
  const [tLeaderResp, setTLeaderResp] = useState('')
  const [tMemberIds, setTMemberIds] = useState<string[]>([])
  const [tPhotoFile, setTPhotoFile] = useState<File | null>(null)
  const [tPhotoPreview, setTPhotoPreview] = useState<string | null>(null)
  const [tRemoveExistingPhoto, setTRemoveExistingPhoto] = useState(false)
  const [savingTeam, setSavingTeam] = useState(false)
  const [teamSuccess, setTeamSuccess] = useState(false)

  // Dedicated Assign Members modal for a team
  const [assignTeamTarget, setAssignTeamTarget] = useState<TeamSummary | null>(null)
  const [assignTeamMemberIds, setAssignTeamMemberIds] = useState<string[]>([])
  const [assigningTeamMembers, setAssigningTeamMembers] = useState(false)
  const [assignSuccess, setAssignSuccess] = useState(false)

  // Project modal
  const [projectModalOpen, setProjectModalOpen] = useState(false)
  const [editingProject, setEditingProject] = useState<ProjectSummary | null>(null)
  const [pName, setPName] = useState('')
  const [pDesc, setPDesc] = useState('')
  const [pTeamId, setPTeamId] = useState('')
  const [pLeaderId, setPLeaderId] = useState('')
  const [pStatus, setPStatus] = useState<ProjectStatus>('planned')
  const [pProgress, setPProgress] = useState(0)
  const [pStartDate, setPStartDate] = useState('')
  const [pExpectedDate, setPExpectedDate] = useState('')
  const [pActualDate, setPActualDate] = useState('')
  const [pOutcome, setPOutcome] = useState('')
  const [pMemberIds, setPMemberIds] = useState<string[]>([])
  const [savingProject, setSavingProject] = useState(false)
  const [projectSuccess, setProjectSuccess] = useState(false)

  // Role modal
  const [roleModalOpen, setRoleModalOpen] = useState(false)
  const [editingRole, setEditingRole] = useState<RoleSummary | null>(null)
  const [rName, setRName] = useState('')
  const [rDesc, setRDesc] = useState('')
  const [rResp, setRResp] = useState('')
  const [rMemberIds, setRMemberIds] = useState<string[]>([])
  const [savingRole, setSavingRole] = useState(false)
  const [roleSuccess, setRoleSuccess] = useState(false)

  // Login appearance upload preview
  const [loginPreviewFile, setLoginPreviewFile] = useState<File | null>(null)
  const [loginPreviewUrl, setLoginPreviewUrl] = useState<string | null>(null)
  const [savingAppearance, setSavingAppearance] = useState(false)
  const loginPhotoInputRef = useRef<HTMLInputElement | null>(null)

  // Website Branding upload preview & size
  const [logoPreviewFile, setLogoPreviewFile] = useState<File | null>(null)
  const [logoPreviewUrl, setLogoPreviewUrl] = useState<string | null>(null)
  const [logoSizeInput, setLogoSizeInput] = useState<number>(branding.logo_size ?? 40)
  const [savingBranding, setSavingBranding] = useState(false)
  const brandingFileInputRef = useRef<HTMLInputElement | null>(null)
  const tabRefs = useRef<Partial<Record<ControlTab, HTMLButtonElement | null>>>({})
  const { containerRef: tabNavRef, rect: tabIndicatorRect } = useSlidingIndicator(
    `${activeTab}:${loading}`,
    '[role="tab"][aria-selected="true"]',
  )

  // Shared Crop & Rotation Editor state
  const [cropTask, setCropTask] = useState<CropTask | null>(null)

  // Photo management
  const [photoUploadingUserId, setPhotoUploadingUserId] = useState<string | null>(null)

  // Admin password change
  const [newAdminPassword, setNewAdminPassword] = useState('')
  const [confirmAdminPassword, setConfirmAdminPassword] = useState('')
  const [showAdminPassword, setShowAdminPassword] = useState(false)
  const [savingPassword, setSavingPassword] = useState(false)
  const [chatBackupModalOpen, setChatBackupModalOpen] = useState(false)
  const [whatsappCancellation, setWhatsappCancellation] = useState<WhatsAppCancellationSetting>({
    enabled: false,
    updated_at: null,
  })
  const [savingWhatsappSetting, setSavingWhatsappSetting] = useState(false)

  // Delete confirmation dialog state
  const [deleteTarget, setDeleteTarget] = useState<
    | { kind: 'member'; item: MemberDirectoryItem }
    | { kind: 'team'; item: TeamSummary }
    | { kind: 'project'; item: ProjectSummary }
    | { kind: 'role'; item: RoleSummary }
    | { kind: 'avatar'; item: MemberDirectoryItem }
    | { kind: 'login_photo' }
    | { kind: 'branding_logo' }
    | null
  >(null)
  const [passwordResetTarget, setPasswordResetTarget] = useState<PasswordResetTarget | null>(null)
  const [navScrollState, setNavScrollState] = useState({ canLeft: false, canRight: false })
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    setLogoSizeInput(branding.logo_size ?? 40)
  }, [branding.logo_size])

  const loadAll = useCallback(async () => {
    try {
      setError(null)
      const [memberList, teamList, projectList, roleList, appearanceSetting, whatsappSetting] =
        await Promise.all([
          fetchMemberDirectory({
            includeAllStatuses: true,
            includeAuthRoles: true,
            adminAccessToken: accessToken,
          }),
          fetchTeams({ includeInactive: true }),
          fetchProjects(),
          fetchRoles(),
          fetchLoginAppearance(),
          fetchWhatsAppCancellationSetting(),
        ])
      setMembers(memberList)
      setTeams(teamList)
      setProjects(projectList)
      setRoles(roleList)
      setAppearance(appearanceSetting)
      setWhatsappCancellation(whatsappSetting)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin control data.')
    } finally {
      setLoading(false)
    }
  }, [accessToken])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const approvedMembers = useMemo(
    () => members.filter((m) => m.approval_status === 'approved'),
    [members],
  )

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase()
    return members
      .filter((m) => {
        if (memberStatusFilter !== 'all' && m.approval_status !== memberStatusFilter) {
          return false
        }
        if (q) {
          return (
            (m.full_name || '').toLowerCase().includes(q) ||
            m.member_id.toLowerCase().includes(q) ||
            (m.email || '').toLowerCase().includes(q) ||
            (m.department || '').toLowerCase().includes(q)
          )
        }
        return true
      })
      .sort((a, b) => {
        const na = (a.full_name || a.member_id).toLowerCase()
        const nb = (b.full_name || b.member_id).toLowerCase()
        return memberSort === 'asc' ? na.localeCompare(nb) : nb.localeCompare(na)
      })
  }, [memberSearch, memberSort, memberStatusFilter, members])

  function toggleInList(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id])
  }

  function openCreateMemberModal() {
    setEditingMember(null)
    setMMemberId('')
    setMEmail('')
    setMPassword('')
    setMFullName('')
    setMDisplayName('')
    setMDepartment('')
    setMJobTitle('')
    setMSkills('')
    setMBio('')
    setMResponsibilities('')
    setMGithubUrl('')
    setMLinkedinUrl('')
    setMTeamIds([])
    setMRoleIds([])
    setMProjectIds([])
    setMemberModalOpen(true)
  }

  function openEditMemberModal(member: MemberDirectoryItem) {
    setEditingMember(member)
    setMMemberId(member.member_id)
    setMEmail(member.email ?? '')
    setMPassword('')
    setMFullName(member.full_name)
    setMDisplayName(member.display_name ?? '')
    setMDepartment(member.department ?? '')
    setMJobTitle(member.job_title ?? '')
    setMSkills((member.skills ?? []).join(', '))
    setMBio(member.bio ?? '')
    setMResponsibilities(member.responsibilities ?? '')
    setMGithubUrl(member.github_url ?? '')
    setMLinkedinUrl(member.linkedin_url ?? '')
    setMTeamIds(member.teams.map((t) => t.id))
    setMRoleIds(member.roles.map((r) => r.id))
    setMProjectIds((member.projects ?? []).map((p) => p.id))
    setMemberModalOpen(true)
  }

  async function handleSaveMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!accessToken) return
    setError(null)
    setSuccess(null)

    const normalizedId = mMemberId.trim().toUpperCase()
    const isUnchangedLegacyId = editingMember && normalizedId === editingMember.member_id
    if (!isUnchangedLegacyId && !MEMBER_ID_REGEX.test(normalizedId)) {
      setError('Member ID must be TC followed by exactly three digits (for example, TC001).')
      return
    }

    const normalizedGithub = mGithubUrl.trim()
    const normalizedLinkedin = mLinkedinUrl.trim()
    if (normalizedGithub && !isValidGitHubUrl(normalizedGithub)) {
      setError('Please enter a valid GitHub profile URL (e.g., https://github.com/username).')
      return
    }
    if (normalizedLinkedin && !isValidLinkedInUrl(normalizedLinkedin)) {
      setError('Please enter a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username).')
      return
    }

    const skills = mSkills
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    try {
      setSavingMember(true)
      if (editingMember) {
        await adminUpdateMember(accessToken, {
          targetUserId: editingMember.id,
          memberId: normalizedId,
          email: mEmail.trim() || undefined,
          fullName: mFullName,
          displayName: mDisplayName,
          department: mDepartment,
          jobTitle: mJobTitle,
          skills,
          bio: mBio,
          responsibilities: mResponsibilities,
          githubUrl: normalizedGithub || undefined,
          linkedinUrl: normalizedLinkedin || undefined,
          teamIds: mTeamIds,
          roleIds: mRoleIds,
          projectIds: mProjectIds,
        })
        setSuccess(`Updated member "${mFullName}" (${normalizedId}).`)
      } else {
        await adminCreateMember(accessToken, {
          memberId: normalizedId,
          email: mEmail,
          password: mPassword,
          fullName: mFullName,
          displayName: mDisplayName,
          department: mDepartment,
          jobTitle: mJobTitle,
          skills,
          bio: mBio,
          responsibilities: mResponsibilities,
          githubUrl: normalizedGithub || undefined,
          linkedinUrl: normalizedLinkedin || undefined,
          teamIds: mTeamIds,
          roleIds: mRoleIds,
          projectIds: mProjectIds,
        })
        setSuccess(`Created member "${mFullName}" (${normalizedId}).`)
      }
      setMemberSuccess(true)
      setTimeout(() => {
        setMemberSuccess(false)
        setMemberModalOpen(false)
      }, 700)
      await loadAll()
    } catch (err) {
      setMemberSuccess(false)
      setError(err instanceof Error ? err.message : 'Failed to save member.')
    } finally {
      setSavingMember(false)
    }
  }

  async function handleQuickApproval(member: MemberDirectoryItem, nextStatus: ApprovalStatus) {
    if (!user) return
    try {
      setError(null)
      setSuccess(null)
      const label = member.full_name || member.member_id
      await updateMemberApprovalStatus(user.id, member.id, nextStatus, label)
      setSuccess(`Updated ${label} status to "${nextStatus}".`)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update status.')
    }
  }

  function openCreateTeamModal() {
    setEditingTeam(null)
    setTName('')
    setTDesc('')
    setTLeaderId('')
    setTLeaderResp('')
    setTMemberIds([])
    setTPhotoFile(null)
    setTPhotoPreview(null)
    setTRemoveExistingPhoto(false)
    setTeamModalOpen(true)
  }

  function openEditTeamModal(team: TeamSummary) {
    setEditingTeam(team)
    setTName(team.name)
    setTDesc(team.description)
    setTLeaderId(team.leader_id ?? '')
    setTLeaderResp(team.leader_responsibilities)
    setTMemberIds(
      members.filter((m) => m.teams.some((t) => t.id === team.id)).map((m) => m.id),
    )
    setTPhotoFile(null)
    setTPhotoPreview(null)
    setTRemoveExistingPhoto(false)
    setTeamModalOpen(true)
  }

  function toggleTeamModalMember(memberId: string) {
    setTMemberIds((prev) => {
      if (prev.includes(memberId)) {
        if (tLeaderId === memberId) {
          setTLeaderId('')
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

  function openAssignTeamMembersModal(team: TeamSummary) {
    setAssignTeamTarget(team)
    setAssignTeamMemberIds(
      members.filter((m) => m.teams.some((t) => t.id === team.id)).map((m) => m.id),
    )
    setError(null)
  }

  function toggleAssignTeamMember(memberId: string) {
    setAssignTeamMemberIds((prev) => {
      if (prev.includes(memberId)) {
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

  async function handleToggleTeamActive(team: TeamSummary) {
    if (!user) return
    try {
      setError(null)
      setSuccess(null)
      const nextActive = !team.is_active
      await setTeamActiveStatus(user.id, team.id, team.name, nextActive)
      await loadAll()
      setSuccess(
        nextActive
          ? `Team "${team.name}" is now active and open for assignments.`
          : `Team "${team.name}" has been deactivated.`,
      )
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update team active status.')
    }
  }

  async function handleAssignTeamMembersSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!assignTeamTarget) return
    try {
      setAssigningTeamMembers(true)
      setError(null)
      setSuccess(null)
      await adminAssignTeamMembers(assignTeamTarget.id, assignTeamMemberIds)
      const targetName = assignTeamTarget.name
      setAssignSuccess(true)
      setTimeout(() => {
        setAssignSuccess(false)
        setAssignTeamTarget(null)
      }, 700)
      await loadAll()
      setSuccess(`Assigned ${assignTeamMemberIds.length} member(s) to team "${targetName}".`)
    } catch (err) {
      setAssignSuccess(false)
      setError(err instanceof Error ? err.message : 'Unable to assign team members.')
    } finally {
      setAssigningTeamMembers(false)
    }
  }

  async function handleSaveTeam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !tName.trim()) return

    if (tMemberIds.length > MAX_TEAM_CAPACITY) {
      setError(`Teams cannot exceed ${MAX_TEAM_CAPACITY} members (including team leader).`)
      return
    }
    if (tLeaderId && !tMemberIds.includes(tLeaderId)) {
      setError('Selected team leader must be an assigned member of this team.')
      return
    }

    try {
      setSavingTeam(true)
      setError(null)
      setSuccess(null)

      let nextPhotoUrl = editingTeam?.photo_url ?? null
      let nextPhotoPath = editingTeam?.photo_path ?? null

      if (tPhotoFile) {
        const uploaded = await uploadTeamPhoto(tPhotoFile, editingTeam?.photo_path)
        nextPhotoUrl = uploaded.url
        nextPhotoPath = uploaded.path
      } else if (tRemoveExistingPhoto && editingTeam) {
        await removeTeamPhotoAsset(editingTeam.photo_path)
        nextPhotoUrl = null
        nextPhotoPath = null
      }

      if (editingTeam) {
        await updateTeam(user.id, editingTeam.id, {
          name: tName,
          description: tDesc,
          leader_id: tLeaderId || null,
          leader_responsibilities: tLeaderResp,
          member_ids: tMemberIds,
          photo_url: nextPhotoUrl,
          photo_path: nextPhotoPath,
        })
        setSuccess(`Updated team "${tName.trim()}".`)
      } else {
        await createTeam(user.id, {
          name: tName,
          description: tDesc,
          leader_id: tLeaderId || null,
          leader_responsibilities: tLeaderResp,
          member_ids: tMemberIds,
          photo_url: nextPhotoUrl,
          photo_path: nextPhotoPath,
        })
        setSuccess(`Created team "${tName.trim()}".`)
      }
      setTeamSuccess(true)
      setTimeout(() => {
        setTeamSuccess(false)
        setTeamModalOpen(false)
      }, 700)
      await loadAll()
    } catch (err) {
      setTeamSuccess(false)
      setError(err instanceof Error ? err.message : 'Unable to save team.')
    } finally {
      setSavingTeam(false)
    }
  }

  function openCreateProjectModal() {
    setEditingProject(null)
    setPName('')
    setPDesc('')
    setPTeamId('')
    setPLeaderId('')
    setPStatus('planned')
    setPProgress(0)
    setPStartDate('')
    setPExpectedDate('')
    setPActualDate('')
    setPOutcome('')
    setPMemberIds([])
    setProjectModalOpen(true)
  }

  function openEditProjectModal(project: ProjectSummary) {
    setEditingProject(project)
    setPName(project.name)
    setPDesc(project.description)
    setPTeamId(project.team_id ?? '')
    setPLeaderId(project.leader_id ?? '')
    setPStatus(project.status)
    setPProgress(project.progress)
    setPStartDate(project.start_date ?? '')
    setPExpectedDate(project.expected_completion_date ?? project.completion_date ?? '')
    setPActualDate(project.actual_completion_date ?? '')
    setPOutcome(project.outcome)
    setPMemberIds(
      members.filter((m) => (m.projects ?? []).some((p) => p.id === project.id)).map((m) => m.id),
    )
    setProjectModalOpen(true)
  }

  async function handleSaveProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !pName.trim()) return

    try {
      setSavingProject(true)
      setError(null)
      setSuccess(null)
      const payload = {
        name: pName,
        description: pDesc,
        team_id: pTeamId || null,
        leader_id: pLeaderId || null,
        status: pStatus,
        progress: Number(pProgress) || 0,
        start_date: pStartDate || null,
        expected_completion_date: pExpectedDate || null,
        actual_completion_date: pActualDate || null,
        outcome: pOutcome,
        member_ids: pMemberIds,
      }
      if (editingProject) {
        await updateProject(user.id, editingProject.id, payload)
        setSuccess(`Updated project "${pName.trim()}".`)
      } else {
        await createProject(user.id, payload)
        setSuccess(`Created project "${pName.trim()}".`)
      }
      setProjectSuccess(true)
      setTimeout(() => {
        setProjectSuccess(false)
        setProjectModalOpen(false)
      }, 700)
      await loadAll()
    } catch (err) {
      setProjectSuccess(false)
      setError(err instanceof Error ? err.message : 'Unable to save project.')
    } finally {
      setSavingProject(false)
    }
  }

  function openCreateRoleModal() {
    setEditingRole(null)
    setRName('')
    setRDesc('')
    setRResp('')
    setRMemberIds([])
    setRoleModalOpen(true)
  }

  function openEditRoleModal(orgRole: RoleSummary) {
    setEditingRole(orgRole)
    setRName(orgRole.name)
    setRDesc(orgRole.description)
    setRResp(orgRole.responsibilities)
    setRMemberIds(
      members.filter((m) => m.roles.some((r) => r.id === orgRole.id)).map((m) => m.id),
    )
    setRoleModalOpen(true)
  }

  async function handleSaveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !rName.trim()) return

    try {
      setSavingRole(true)
      setError(null)
      setSuccess(null)
      if (editingRole) {
        await updateOrganizationalRole(user.id, editingRole.id, {
          name: rName,
          description: rDesc,
          responsibilities: rResp,
        })
        await setRoleAssignedMembers(user.id, editingRole.id, rName.trim(), rMemberIds)
        setSuccess(`Updated role "${rName.trim()}".`)
      } else {
        const created = await createOrganizationalRole(user.id, {
          name: rName,
          description: rDesc,
          responsibilities: rResp,
        })
        if (rMemberIds.length > 0) {
          await setRoleAssignedMembers(user.id, created.id, created.name, rMemberIds)
        }
        setSuccess(`Created role "${created.name}".`)
      }
      setRoleSuccess(true)
      setTimeout(() => {
        setRoleSuccess(false)
        setRoleModalOpen(false)
      }, 700)
      await loadAll()
    } catch (err) {
      setRoleSuccess(false)
      setError(err instanceof Error ? err.message : 'Unable to save role.')
    } finally {
      setSavingRole(false)
    }
  }

  async function handleTeamLeaderQuickAction(team: TeamSummary, nextLeaderId: string | null) {
    if (!user) return
    try {
      setError(null)
      setSuccess(null)
      await updateTeamLeader(
        user.id,
        team.id,
        team.name,
        nextLeaderId,
        team.leader_responsibilities,
      )
      setSuccess(
        nextLeaderId
          ? `Updated team leader for "${team.name}".`
          : `Removed team leader from "${team.name}".`,
      )
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update team leader.')
    }
  }

  function handleSelectMemberPhotoForCrop(member: MemberDirectoryItem, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationErr = validateImageFile(file, 2 * 1024 * 1024)
    if (validationErr) {
      setError(validationErr)
      return
    }
    setError(null)
    setCropTask({ kind: 'member_avatar', member, file })
  }

  function handleSelectTeamPhotoForCrop(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationErr = validateImageFile(file, 5 * 1024 * 1024)
    if (validationErr) {
      setError(validationErr)
      return
    }
    setError(null)
    setCropTask({ kind: 'team_photo', file })
  }

  function handleSelectLoginPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationErr = validateImageFile(file, 5 * 1024 * 1024)
    if (validationErr) {
      setError(validationErr)
      return
    }
    setError(null)
    setCropTask({ kind: 'login_photo', file })
  }

  function handleSelectBrandingLogo(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const validationErr = validateImageFile(file, 5 * 1024 * 1024)
    if (validationErr) {
      setError(validationErr)
      return
    }
    setError(null)
    setCropTask({ kind: 'branding_logo', file })
  }

  async function handleCropConfirmed(editedFile: File, previewUrl: string) {
    if (!cropTask || !user) {
      setCropTask(null)
      return
    }
    const activeTask = cropTask
    setCropTask(null)

    if (activeTask.kind === 'member_avatar') {
      try {
        setPhotoUploadingUserId(activeTask.member.id)
        setError(null)
        setSuccess(null)
        await uploadMemberAvatar(
          activeTask.member.id,
          editedFile,
          activeTask.member.avatar_url,
          user.id,
        )
        setSuccess(
          `Updated profile photo for ${activeTask.member.full_name || activeTask.member.member_id}.`,
        )
        await loadAll()
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to upload member photo.')
      } finally {
        setPhotoUploadingUserId(null)
      }
      return
    }

    if (activeTask.kind === 'team_photo') {
      setTRemoveExistingPhoto(false)
      setTPhotoFile(editedFile)
      setTPhotoPreview(previewUrl)
      return
    }

    if (activeTask.kind === 'login_photo') {
      if (loginPreviewUrl) URL.revokeObjectURL(loginPreviewUrl)
      setLoginPreviewFile(editedFile)
      setLoginPreviewUrl(previewUrl)
      return
    }

    if (activeTask.kind === 'branding_logo') {
      if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl)
      setLogoPreviewFile(editedFile)
      setLogoPreviewUrl(previewUrl)
    }
  }

  function handleDiscardBrandingChanges() {
    if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl)
    setLogoPreviewFile(null)
    setLogoPreviewUrl(null)
    setLogoSizeInput(branding.logo_size ?? 40)
  }

  function handleDiscardLoginPhotoPreview() {
    if (loginPreviewUrl) URL.revokeObjectURL(loginPreviewUrl)
    setLoginPreviewFile(null)
    setLoginPreviewUrl(null)
  }

  async function handleSaveBrandingLogo() {
    if (!user) return
    try {
      setSavingBranding(true)
      setError(null)
      setSuccess(null)
      if (logoPreviewFile) {
        const updated = await saveWebsiteBrandingLogo(
          user.id,
          logoPreviewFile,
          logoSizeInput,
          branding.logo_path,
        )
        setBranding(updated)
        if (logoPreviewUrl) URL.revokeObjectURL(logoPreviewUrl)
        setLogoPreviewFile(null)
        setLogoPreviewUrl(null)
        setSuccess('Website logo and display size updated across Team Connect.')
      } else {
        const updated = await updateWebsiteBrandingSize(user.id, logoSizeInput, branding)
        setBranding(updated)
        setSuccess('Logo display size updated across Team Connect.')
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update website branding.')
    } finally {
      setSavingBranding(false)
    }
  }

  async function handleSaveLoginAppearance() {
    if (!user || !loginPreviewFile) return
    try {
      setSavingAppearance(true)
      setError(null)
      setSuccess(null)
      const updated = await uploadLoginAppearanceImage(
        user.id,
        loginPreviewFile,
        appearance.display_image_path,
      )
      setAppearance(updated)
      if (loginPreviewUrl) URL.revokeObjectURL(loginPreviewUrl)
      setLoginPreviewFile(null)
      setLoginPreviewUrl(null)
      setSuccess('Login page display photo updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update login page appearance.')
    } finally {
      setSavingAppearance(false)
    }
  }

  async function handleConfirmDelete() {
    if (!user || !deleteTarget) return
    try {
      setDeleting(true)
      setError(null)
      setSuccess(null)

      if (deleteTarget.kind === 'member') {
        await adminDeleteMember(accessToken, deleteTarget.item.id)
        setSuccess(
          `Deleted member "${deleteTarget.item.full_name || deleteTarget.item.member_id}".`,
        )
      } else if (deleteTarget.kind === 'team') {
        await deleteTeam(user.id, deleteTarget.item.id, deleteTarget.item.name)
        setSuccess(`Deleted team "${deleteTarget.item.name}".`)
      } else if (deleteTarget.kind === 'project') {
        await deleteProject(user.id, deleteTarget.item.id, deleteTarget.item.name)
        setSuccess(`Deleted project "${deleteTarget.item.name}".`)
      } else if (deleteTarget.kind === 'role') {
        await deleteOrganizationalRole(user.id, deleteTarget.item.id, deleteTarget.item.name)
        setSuccess(`Deleted role "${deleteTarget.item.name}".`)
      } else if (deleteTarget.kind === 'avatar') {
        await removeMemberAvatar(deleteTarget.item.id, deleteTarget.item.avatar_url, user.id)
        setSuccess(
          `Removed profile photo for ${deleteTarget.item.full_name || deleteTarget.item.member_id}.`,
        )
      } else if (deleteTarget.kind === 'login_photo') {
        const cleared = await removeLoginAppearanceImage(user.id, appearance.display_image_path)
        setAppearance(cleared)
        setLoginPreviewFile(null)
        setLoginPreviewUrl(null)
        setSuccess('Removed login page display photo.')
      } else if (deleteTarget.kind === 'branding_logo') {
        const cleared = await removeWebsiteBrandingLogo(
          user.id,
          logoSizeInput,
          branding.logo_path,
        )
        setBranding(cleared)
        setLogoPreviewFile(null)
        setLogoPreviewUrl(null)
        setSuccess('Removed Team Connect website logo.')
      }

      setDeleteTarget(null)
      await loadAll()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete operation failed.')
    } finally {
      setDeleting(false)
    }
  }

  async function handleUpdateAdminPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setSuccess(null)
    if (newAdminPassword.length < 6) {
      setError('New password must be at least 6 characters.')
      return
    }
    if (newAdminPassword !== confirmAdminPassword) {
      setError('Passwords do not match.')
      return
    }
    setSavingPassword(true)
    const res = await updatePassword(newAdminPassword)
    setSavingPassword(false)
    if (res.error) {
      setError(res.error)
      return
    }
    setNewAdminPassword('')
    setConfirmAdminPassword('')
    setSuccess('Administrator password updated.')
  }

  async function handleToggleWhatsappCancellation() {
    if (!user?.id || savingWhatsappSetting) return
    const nextEnabled = !whatsappCancellation.enabled
    setError(null)
    setSuccess(null)
    setSavingWhatsappSetting(true)
    try {
      const updated = await updateWhatsAppCancellationSetting(user.id, nextEnabled)
      setWhatsappCancellation(updated)
      setSuccess(
        `WhatsApp Cancellation Notification turned ${updated.enabled ? 'ON' : 'OFF'}.`,
      )
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to update WhatsApp Cancellation Notification setting.',
      )
    } finally {
      setSavingWhatsappSetting(false)
    }
  }

  const tabs: Array<{ id: ControlTab; label: string; icon: typeof Users }> = [
    { id: 'members', label: 'Members', icon: Users },
    { id: 'teams', label: 'Teams', icon: UsersRound },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'leaders', label: 'Team Leaders', icon: UserCheck },
    { id: 'roles', label: 'Roles', icon: Shield },
    { id: 'login-history', label: 'Login History', icon: History },
    { id: 'activity-history', label: 'Activity History', icon: ClipboardList },
    { id: 'photos', label: 'Member Photos', icon: Camera },
    { id: 'branding', label: 'Logo Change', icon: Sparkles },
    { id: 'appearance', label: 'Login Appearance', icon: ImageIcon },
    { id: 'moderation', label: 'Chat & Security', icon: MessageSquare },
  ]

  useEffect(() => {
    const el = tabNavRef.current
    if (!el) return

    const updateScrollHints = () => {
      const maxScroll = el.scrollWidth - el.clientWidth
      setNavScrollState({
        canLeft: el.scrollLeft > 8,
        canRight: maxScroll - el.scrollLeft > 8,
      })
    }

    updateScrollHints()
    el.addEventListener('scroll', updateScrollHints, { passive: true })
    window.addEventListener('resize', updateScrollHints)
    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollHints) : null
    observer?.observe(el)

    return () => {
      el.removeEventListener('scroll', updateScrollHints)
      window.removeEventListener('resize', updateScrollHints)
      observer?.disconnect()
    }
  }, [tabNavRef, loading])

  useEffect(() => {
    const button = tabRefs.current[activeTab]
    if (button) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      button.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      })
    }
  }, [activeTab])

  function scrollAdminNav(direction: -1 | 1) {
    const el = tabNavRef.current
    if (!el) return
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollBy({
      left: direction * 240,
      behavior: reduced ? 'auto' : 'smooth',
    })
  }

  function selectTab(nextTab: ControlTab) {
    setActiveTab(nextTab)
    setError(null)
    setSuccess(null)
    const button = tabRefs.current[nextTab]
    if (button) {
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      button.scrollIntoView({
        behavior: reduced ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      })
    }
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let nextIndex: number | null = null
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % tabs.length
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + tabs.length) % tabs.length
    } else if (event.key === 'Home') {
      nextIndex = 0
    } else if (event.key === 'End') {
      nextIndex = tabs.length - 1
    }

    if (nextIndex !== null) {
      event.preventDefault()
      const nextTab = tabs[nextIndex].id
      selectTab(nextTab)
      tabRefs.current[nextTab]?.focus()
    }
  }

  const confirmDialogMeta = (() => {
    if (!deleteTarget) return { title: '', label: '', desc: '' }
    switch (deleteTarget.kind) {
      case 'member':
        return {
          title: 'Delete Member Account',
          label: `${deleteTarget.item.full_name || deleteTarget.item.member_id} (${deleteTarget.item.member_id})`,
          desc: 'This permanently deletes the member account, clears team/project leadership links, and removes associated memberships.',
        }
      case 'team':
        return {
          title: 'Delete Team',
          label: deleteTarget.item.name,
          desc: 'This removes the team and its member assignments. Assigned projects will be detached safely.',
        }
      case 'project':
        return {
          title: 'Delete Project',
          label: deleteTarget.item.name,
          desc: 'This permanently removes the project and its member assignments.',
        }
      case 'role':
        return {
          title: 'Delete Organizational Role',
          label: deleteTarget.item.name,
          desc: 'Only unused organizational roles can be deleted. Assigned members must be unassigned first.',
        }
      case 'avatar':
        return {
          title: 'Remove Member Profile Photo',
          label: deleteTarget.item.full_name || deleteTarget.item.member_id,
          desc: 'This deletes the member photo from private Supabase Storage.',
        }
      case 'login_photo':
        return {
          title: 'Remove Login Page Display Photo',
          label: 'Login Page Appearance Banner',
          desc: 'This removes the custom image displayed on the Team Connect sign-in page.',
        }
      case 'branding_logo':
        return {
          title: 'Remove Team Connect Logo',
          label: 'Team Connect Logo',
          desc: 'This removes the custom logo from the navigation bar, sidebar, login page, and headers, reverting to the default TC mark.',
        }
    }
  })()

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="section-title">Admin Control Panel</h1>
            <Badge variant="info">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Administrator Only
              </span>
            </Badge>
          </div>
          <p className="section-subtitle mt-1">
            Centralized management for members, teams, projects, leaders, roles, photos, login appearance, and chat moderation.
          </p>
        </div>
      </div>

      {/* Admin Control Liquid Glass Navigation Bar */}
      <div className="admin-control-nav-container flex items-center gap-2 sm:gap-3 w-full">
        <button
          type="button"
          onClick={() => scrollAdminNav(-1)}
          disabled={!navScrollState.canLeft}
          aria-label="Scroll navigation left"
          className={`shrink-0 w-9 h-9 rounded-full border border-white/20 bg-slate-950/80 backdrop-blur-md text-cyan-200 hover:text-white hover:bg-violet-600/80 hover:border-white/40 shadow-md flex items-center justify-center transition-all ${
            !navScrollState.canLeft
              ? 'opacity-25 cursor-not-allowed pointer-events-none'
              : 'opacity-90 hover:opacity-100 hover:scale-105 active:scale-95'
          }`}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <div className="admin-control-nav-wrap flex-1 min-w-0 relative">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1 rounded-2xl bg-gradient-to-r from-violet-600/20 via-purple-500/15 to-cyan-400/20 blur-xl opacity-80"
          />
          <div
            ref={tabNavRef}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && tabNavRef.current) {
                tabNavRef.current.scrollLeft += e.deltaY
              }
            }}
            className="admin-control-nav tc-scrollbar-x relative z-10"
            role="tablist"
            aria-label="Admin control sections"
          >
          {tabIndicatorRect.visible && (
            <span
              aria-hidden="true"
              className="tc-nav-indicator z-0"
              style={{
                width: tabIndicatorRect.width,
                height: tabIndicatorRect.height,
                transform: `translate3d(${tabIndicatorRect.x}px, ${tabIndicatorRect.y}px, 0)`,
              }}
            />
          )}
          {tabs.map((tab, index) => {
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el
                }}
                type="button"
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => selectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                className={`group relative z-10 tc-nav-pressable admin-control-tab focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                  isActive
                    ? tabIndicatorRect.visible
                      ? 'text-white font-semibold'
                      : 'admin-control-tab--active'
                    : ''
                }`}
              >
                <tab.icon className="w-3.5 h-3.5 shrink-0 tc-icon-interactive" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <button
        type="button"
        onClick={() => scrollAdminNav(1)}
        disabled={!navScrollState.canRight}
        aria-label="Scroll navigation right"
        className={`shrink-0 w-9 h-9 rounded-full border border-white/20 bg-slate-950/80 backdrop-blur-md text-cyan-200 hover:text-white hover:bg-violet-600/80 hover:border-white/40 shadow-md flex items-center justify-center transition-all ${
          !navScrollState.canRight
            ? 'opacity-25 cursor-not-allowed pointer-events-none'
            : 'opacity-90 hover:opacity-100 hover:scale-105 active:scale-95'
        }`}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {success && (
        <ToastBanner variant="success" message={success} onDismiss={() => setSuccess(null)} />
      )}

      {loading ? (
        <PageLoadingSkeleton cards={4} />
      ) : (
        <>
          {/* A. MEMBERS */}
          {activeTab === 'members' && (
            <div className="space-y-4">
              {/* Workspace Capacity Header Bar */}
              <div className="glass-nav p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3 border border-white/20">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-500/25 to-cyan-500/25 border border-white/30 flex items-center justify-center text-cyan-200 shrink-0">
                    <Users className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-bold text-white">
                        Workspace Capacity: <span className="text-cyan-300 font-extrabold tabular-nums">{approvedMembers.length}/20</span> Members
                      </p>
                      <Badge variant={approvedMembers.length >= MAX_WORKSPACE_CAPACITY ? 'danger' : 'success'}>
                        {approvedMembers.length >= MAX_WORKSPACE_CAPACITY
                          ? 'Workspace Full (20/20)'
                          : `${MAX_WORKSPACE_CAPACITY - approvedMembers.length} space(s) available`}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      Target workspace arrangement: 4 teams of 5 members each (20 members maximum).
                    </p>
                  </div>
                </div>
                {approvedMembers.length >= MAX_WORKSPACE_CAPACITY && (
                  <span className="text-xs font-semibold text-rose-300 bg-rose-500/15 border border-rose-400/30 px-3 py-1 rounded-full">
                    Max capacity reached — new registrations blocked
                  </span>
                )}
              </div>

              <Card padding="sm">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-col sm:flex-row gap-3 flex-1">
                    <div className="relative flex-1 max-w-md">
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
                      <input
                        type="text"
                        value={memberSearch}
                        aria-label="Search members by name, Member ID, email, or department"
                        onChange={(e) => setMemberSearch(e.target.value)}
                        placeholder="Search by name, Member ID, email, or department..."
                        className="input-field pl-10 py-2 text-sm"
                      />
                    </div>
                    <select
                      value={memberStatusFilter}
                      aria-label="Filter members by status"
                      onChange={(e) => setMemberStatusFilter(e.target.value)}
                      className="input-field py-2 text-sm sm:w-44"
                    >
                      <option value="all">All Statuses</option>
                      <option value="pending">Pending</option>
                      <option value="approved">Approved (Active)</option>
                      <option value="suspended">Suspended (Inactive)</option>
                      <option value="rejected">Rejected</option>
                    </select>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setMemberSort((s) => (s === 'asc' ? 'desc' : 'asc'))}
                    >
                      Sort {memberSort === 'asc' ? 'A–Z' : 'Z–A'}
                    </Button>
                  </div>
                  <Button icon={<UserPlus className="w-4 h-4" />} onClick={openCreateMemberModal}>
                    Add Member
                  </Button>
                </div>
              </Card>

              {/* Liquid Glass Member Table (Desktop) */}
              <div className="hidden xl:block glass-table-wrap">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-white/15 bg-white/[0.08] text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                        <th className="py-3.5 px-5">Member</th>
                        <th className="py-3.5 px-4">Member ID</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">Department &amp; Title</th>
                        <th className="py-3.5 px-4">Team &amp; Roles</th>
                        <th className="py-3.5 px-5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/12 text-sm">
                      {filteredMembers.map((member) => {
                        const name = member.full_name || member.display_name || member.member_id
                        const isSelf = member.id === user?.id
                        return (
                          <tr key={member.id} className="hover:bg-white/[0.07] transition-colors">
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3 min-w-0">
                                <Avatar
                                  name={name}
                                  src={member.resolved_avatar_url ?? undefined}
                                  size="md"
                                />
                                <div className="min-w-0">
                                  <Link
                                    to={`/members/${member.id}`}
                                    className="font-semibold text-white hover:text-cyan-200 transition-colors block truncate"
                                  >
                                    {name}
                                  </Link>
                                  <p className="text-xs text-slate-300 truncate">
                                    {member.email || 'No email'}
                                  </p>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <Badge variant="info">{member.member_id}</Badge>
                                {member.auth_role && (
                                  <Badge variant="default">{member.auth_role}</Badge>
                                )}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex flex-col gap-1">
                                <Badge variant={statusBadgeVariant[member.approval_status]}>
                                  {statusLabelMap[member.approval_status]}
                                </Badge>
                                <PresenceBadge
                                  userId={member.id}
                                  isOnline={member.is_online}
                                  lastSeenAt={member.last_seen_at}
                                  compact
                                />
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-200">
                              <p className="font-medium text-white">{member.job_title || '—'}</p>
                              <p>{member.department || 'No department'}</p>
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-200">
                              <p>
                                <strong className="text-white">Team:</strong>{' '}
                                {member.teams.length > 0
                                  ? member.teams.map((t) => t.name).join(', ')
                                  : 'Unassigned'}
                              </p>
                              <p className="truncate max-w-[200px]">
                                <strong className="text-white">Roles:</strong>{' '}
                                {member.roles.length > 0
                                  ? member.roles.map((r) => r.name).join(', ')
                                  : 'None'}
                              </p>
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {member.approval_status === 'pending' && (
                                  <>
                                    <Button
                                      size="sm"
                                      icon={<Check className="w-3.5 h-3.5" />}
                                      onClick={() => void handleQuickApproval(member, 'approved')}
                                    >
                                      Approve
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="danger"
                                      icon={<X className="w-3.5 h-3.5" />}
                                      onClick={() => void handleQuickApproval(member, 'rejected')}
                                    >
                                      Reject
                                    </Button>
                                  </>
                                )}
                                {member.approval_status === 'approved' && !isSelf && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => void handleQuickApproval(member, 'suspended')}
                                  >
                                    Deactivate
                                  </Button>
                                )}
                                {(member.approval_status === 'suspended' ||
                                  member.approval_status === 'rejected') && (
                                  <Button
                                    size="sm"
                                    variant="aqua"
                                    onClick={() => void handleQuickApproval(member, 'approved')}
                                  >
                                    Activate
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={<Edit3 className="w-3.5 h-3.5" />}
                                  onClick={() => openEditMemberModal(member)}
                                >
                                  Edit
                                </Button>
                                {!isSelf && member.auth_role !== 'admin' && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    icon={<KeyRound className="w-3.5 h-3.5" />}
                                    onClick={() =>
                                      setPasswordResetTarget({
                                        id: member.id,
                                        member_id: member.member_id,
                                        full_name: member.full_name,
                                        display_name: member.display_name,
                                        email: member.email,
                                        auth_role: member.auth_role,
                                      })
                                    }
                                  >
                                    Reset Password
                                  </Button>
                                )}
                                {!isSelf && (
                                  <Button
                                    size="sm"
                                    variant="danger"
                                    icon={<Trash2 className="w-3.5 h-3.5" />}
                                    onClick={() => setDeleteTarget({ kind: 'member', item: member })}
                                  >
                                    Delete
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Mobile / Tablet Member Cards */}
              <div className="xl:hidden space-y-3">
                {filteredMembers.map((member) => {
                  const name = member.full_name || member.display_name || member.member_id
                  const isSelf = member.id === user?.id
                  return (
                    <Card key={member.id} padding="sm">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                          <Avatar
                            name={name}
                            src={member.resolved_avatar_url ?? undefined}
                            size="lg"
                            glow
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <Link
                                to={`/members/${member.id}`}
                                className="font-semibold text-white hover:text-cyan-200"
                              >
                                {name}
                              </Link>
                              <Badge variant="info">{member.member_id}</Badge>
                              <Badge variant={statusBadgeVariant[member.approval_status]}>
                                {statusLabelMap[member.approval_status]}
                              </Badge>
                              {member.auth_role && (
                                <Badge variant="default">{member.auth_role}</Badge>
                              )}
                            </div>
                            <p className="text-xs text-slate-200 truncate">
                              {member.email ? `${member.email} • ` : ''}
                              {[member.job_title, member.department].filter(Boolean).join(' • ') ||
                                'No job/department set'}
                            </p>
                            <div className="flex flex-wrap gap-2 text-xs text-slate-200">
                              <span>
                                <strong className="text-white">Team:</strong>{' '}
                                {member.teams.length > 0
                                  ? member.teams.map((t) => t.name).join(', ')
                                  : 'None'}
                              </span>
                              <span>•</span>
                              <span>
                                <strong className="text-white">Roles:</strong>{' '}
                                {member.roles.length > 0
                                  ? member.roles.map((r) => r.name).join(', ')
                                  : 'None'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {member.approval_status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                icon={<Check className="w-3.5 h-3.5" />}
                                onClick={() => void handleQuickApproval(member, 'approved')}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                icon={<X className="w-3.5 h-3.5" />}
                                onClick={() => void handleQuickApproval(member, 'rejected')}
                              >
                                Reject
                              </Button>
                            </>
                          )}
                          {member.approval_status === 'approved' && !isSelf && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => void handleQuickApproval(member, 'suspended')}
                            >
                              Deactivate
                            </Button>
                          )}
                          {(member.approval_status === 'suspended' ||
                            member.approval_status === 'rejected') && (
                            <Button
                              size="sm"
                              variant="aqua"
                              onClick={() => void handleQuickApproval(member, 'approved')}
                            >
                              Activate
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Edit3 className="w-3.5 h-3.5" />}
                            onClick={() => openEditMemberModal(member)}
                          >
                            Edit
                          </Button>
                          {!isSelf && member.auth_role !== 'admin' && (
                            <Button
                              size="sm"
                              variant="secondary"
                              icon={<KeyRound className="w-3.5 h-3.5" />}
                              onClick={() =>
                                setPasswordResetTarget({
                                  id: member.id,
                                  member_id: member.member_id,
                                  full_name: member.full_name,
                                  display_name: member.display_name,
                                  email: member.email,
                                  auth_role: member.auth_role,
                                })
                              }
                            >
                              Reset Password
                            </Button>
                          )}
                          {!isSelf && (
                            <Button
                              size="sm"
                              variant="danger"
                              icon={<Trash2 className="w-3.5 h-3.5" />}
                              onClick={() => setDeleteTarget({ kind: 'member', item: member })}
                            >
                              Delete
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  )
                })}
              </div>
            </div>
          )}

          {/* B. TEAMS */}
          {activeTab === 'teams' && (
            <div className="space-y-4">
              <div className="flex flex-wrap justify-between items-center gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {teams.length} Team(s) Configured
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Capacity: 5 members maximum per team (target: 4–5 members). Teams can remain temporarily below 4 during assignment.
                  </p>
                </div>
                <Button icon={<Plus className="w-4 h-4" />} onClick={openCreateTeamModal}>
                  Create Team
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {teams.map((team) => (
                  <Card key={team.id} className="space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {team.photo_url ? (
                          <img
                            src={team.photo_url}
                            alt={team.name}
                            loading="lazy"
                            className="w-16 h-12 rounded-2xl object-cover border border-white/40 shadow-md shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 text-cyan-100 flex items-center justify-center shrink-0">
                            <UsersRound className="w-5 h-5" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <Link
                              to={`/teams/${team.id}`}
                              className="text-lg font-semibold text-white hover:text-cyan-200 transition-colors"
                            >
                              {team.name}
                            </Link>
                            <Badge variant={team.is_active ? 'success' : 'danger'}>
                              {team.is_active ? 'Active' : 'Inactive'}
                            </Badge>
                          </div>
                          <p className="text-sm text-slate-200 mt-1 line-clamp-2">
                            {team.description || 'No description'}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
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
                        <span className="text-[11px] font-medium text-cyan-200">
                          {team.isFull
                            ? 'Team Full (5/5)'
                            : team.memberCount < 4
                            ? `Under target (${team.memberCount}/5)`
                            : `${team.availableSpaces} space${team.availableSpaces === 1 ? '' : 's'} left`}
                        </span>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Avatar
                            name={team.leader?.full_name || team.leader?.member_id || 'Unassigned'}
                            src={team.leader?.resolved_avatar_url ?? undefined}
                            size="xs"
                          />
                          <span className="text-slate-200">
                            Leader:{' '}
                            <strong className="text-white">
                              {team.leader?.full_name || team.leader?.member_id || 'Unassigned'}
                            </strong>
                          </span>
                        </div>
                        <AvatarStack
                          members={team.membersPreview.map((m) => ({
                            id: m.id,
                            name: m.name,
                            src: m.resolved_avatar_url,
                          }))}
                        />
                      </div>
                      <div className="w-full h-2 bg-white/12 rounded-full overflow-hidden border border-white/15">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            team.isFull
                              ? 'bg-gradient-to-r from-rose-400 to-pink-500 shadow-[0_0_12px_rgba(244,63,94,0.6)]'
                              : 'bg-gradient-to-r from-cyan-300 via-violet-400 to-pink-400 shadow-[0_0_12px_rgba(124,77,255,0.55)]'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((team.memberCount / team.max_members) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>

                    <div className="text-xs text-slate-200 flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-white/15">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="aqua"
                          icon={<UserPlus className="w-3.5 h-3.5" />}
                          onClick={() => openAssignTeamMembersModal(team)}
                        >
                          Assign Members
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleToggleTeamActive(team)}
                        >
                          {team.is_active ? 'Deactivate' : 'Activate'}
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Edit3 className="w-3.5 h-3.5" />}
                          onClick={() => openEditTeamModal(team)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          icon={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={() => setDeleteTarget({ kind: 'team', item: team })}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* C. PROJECTS */}
          {activeTab === 'projects' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center gap-3">
                <p className="text-sm text-slate-200">{projects.length} project(s) configured</p>
                <Button icon={<Plus className="w-4 h-4" />} onClick={openCreateProjectModal}>
                  Add Project
                </Button>
              </div>
              <div className="space-y-3">
                {projects.map((project) => (
                  <Card key={project.id} padding="sm">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <Link
                            to={`/projects/${project.id}`}
                            className="font-semibold text-white hover:text-cyan-200 transition-colors"
                          >
                            {project.name}
                          </Link>
                          <Badge variant={projectStatusVariant[project.status]}>
                            {projectStatusLabel[project.status]}
                          </Badge>
                          {project.team && <Badge variant="default">{project.team.name}</Badge>}
                        </div>
                        <p className="text-xs text-slate-200">
                          Leader: {project.leader?.full_name || project.leader?.member_id || 'Unassigned'} •
                          Progress: {project.progress}% • Start: {project.start_date || 'TBD'} •
                          Expected: {project.expected_completion_date || 'TBD'}
                        </p>
                      </div>
                      <div className="flex gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Edit3 className="w-3.5 h-3.5" />}
                          onClick={() => openEditProjectModal(project)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          icon={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={() => setDeleteTarget({ kind: 'project', item: project })}
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* D. TEAM LEADERS */}
          {activeTab === 'leaders' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-200">
                Appoint, change, or remove team leaders. Only members already assigned to a team can be appointed as its leader (max {MAX_TEAM_CAPACITY} members per team).
              </p>
              <div className="space-y-3">
                {teams.map((team) => {
                  const teamAssignedMembers = approvedMembers.filter((m) =>
                    m.teams.some((t) => t.id === team.id),
                  )
                  return (
                    <Card key={team.id} padding="sm">
                      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <Avatar
                            name={team.leader?.full_name || team.leader?.member_id || 'Unassigned'}
                            src={team.leader?.resolved_avatar_url ?? undefined}
                            size="md"
                          />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold text-white">{team.name}</p>
                              <Badge variant={team.isFull ? 'danger' : 'info'}>
                                {team.memberCount}/{team.max_members}
                              </Badge>
                            </div>
                            <p className="text-xs text-slate-200">
                              Current leader:{' '}
                              <strong className="text-white">
                                {team.leader?.full_name || team.leader?.member_id || 'None assigned'}
                              </strong>
                            </p>
                            {teamAssignedMembers.length === 0 && (
                              <p className="text-[11px] text-amber-200 mt-0.5">
                                Assign members to this team first before appointing a leader.
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={team.leader_id ?? ''}
                            disabled={teamAssignedMembers.length === 0 && !team.leader_id}
                            onChange={(e) =>
                              void handleTeamLeaderQuickAction(team, e.target.value || null)
                            }
                            className="input-field py-2 text-sm sm:w-64"
                            aria-label={`Select leader for ${team.name}`}
                          >
                            <option value="">Unassigned (No leader)</option>
                            {teamAssignedMembers.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.full_name || m.member_id} ({m.member_id})
                              </option>
                            ))}
                          </select>
                          {team.leader_id && (
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => void handleTeamLeaderQuickAction(team, null)}
                            >
                              Remove Leader
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  )
                })}
              </div>
            </div>
          )}

          {/* E. ORGANIZATIONAL ROLES */}
          {activeTab === 'roles' && (
            <div className="space-y-4">
              <div className="flex justify-between items-center gap-3">
                <p className="text-sm text-slate-200">
                  Manage functional organizational roles (separate from Admin/Member auth access).
                </p>
                <Button icon={<Plus className="w-4 h-4" />} onClick={openCreateRoleModal}>
                  Add Role
                </Button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {roles.map((orgRole) => (
                  <Card key={orgRole.id} className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          to={`/roles/${orgRole.id}`}
                          className="font-semibold text-white hover:text-cyan-200 transition-colors"
                        >
                          {orgRole.name}
                        </Link>
                        <p className="text-xs text-slate-200 mt-0.5">{orgRole.description}</p>
                      </div>
                      <Badge variant="info">{orgRole.memberCount} assigned</Badge>
                    </div>
                    <div className="flex justify-end gap-2 pt-3 border-t border-white/15">
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Edit3 className="w-3.5 h-3.5" />}
                        onClick={() => openEditRoleModal(orgRole)}
                      >
                        Edit &amp; Assign
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => setDeleteTarget({ kind: 'role', item: orgRole })}
                      >
                        Delete
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          )}

          {/* F. MEMBER PHOTOS */}
          {activeTab === 'photos' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {members.map((member) => {
                const name = member.full_name || member.display_name || member.member_id
                const isUploading = photoUploadingUserId === member.id
                return (
                  <Card key={member.id} className="space-y-4">
                    <div className="flex items-center gap-3">
                      <Avatar
                        name={name}
                        src={member.resolved_avatar_url ?? undefined}
                        size="lg"
                        glow
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-white truncate">{name}</p>
                        <p className="text-xs text-cyan-200">{member.member_id}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full border border-white/30 bg-white/15 hover:bg-white/25 text-xs font-medium text-white cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-cyan-300">
                        <Upload className="w-3.5 h-3.5" />
                        {isUploading ? 'Uploading...' : 'Change & Crop Photo'}
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          className="sr-only"
                          disabled={isUploading}
                          onChange={(e) => handleSelectMemberPhotoForCrop(member, e)}
                        />
                      </label>
                      {member.avatar_url && (
                        <Button
                          size="sm"
                          variant="danger"
                          icon={<Trash2 className="w-3.5 h-3.5" />}
                          onClick={() => setDeleteTarget({ kind: 'avatar', item: member })}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </Card>
                )
              })}
            </div>
          )}

          {/* G. LOGO CHANGE */}
          {activeTab === 'branding' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="space-y-5">
                <div>
                  <h2 className="text-lg font-semibold text-white">Logo Change</h2>
                  <p className="text-sm text-slate-200 mt-1">
                    Upload, replace, resize, or remove the Team Connect logo displayed on the login page, sidebar, navigation bar, and headers.
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm font-medium text-slate-100">
                    <label htmlFor="logoSizeRange">Logo Display Size</label>
                    <Badge variant="info">
                      <span className="tabular-nums">{logoSizeInput} px</span>
                    </Badge>
                  </div>
                  <input
                    id="logoSizeRange"
                    type="range"
                    min={24}
                    max={80}
                    step={2}
                    value={logoSizeInput}
                    aria-valuetext={`${logoSizeInput} pixels`}
                    disabled={savingBranding}
                    onChange={(e) => setLogoSizeInput(Number(e.target.value))}
                    className="w-full accent-violet-400 cursor-pointer disabled:opacity-50"
                  />
                  <div className="flex justify-between text-xs text-slate-200 tabular-nums">
                    <span>Compact (24 px)</span>
                    <span>Standard (40 px)</span>
                    <span>Large (80 px)</span>
                  </div>
                </div>

                <input
                  ref={brandingFileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  aria-label="Upload Team Connect logo image"
                  disabled={savingBranding}
                  onChange={handleSelectBrandingLogo}
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    icon={<Upload className="w-4 h-4" />}
                    disabled={savingBranding}
                    onClick={() => brandingFileInputRef.current?.click()}
                  >
                    {branding.logo_url || logoPreviewUrl ? 'Change Logo' : 'Upload Logo'}
                  </Button>

                  {(logoPreviewFile || logoSizeInput !== branding.logo_size) && (
                    <>
                      <Button
                        type="button"
                        variant="aqua"
                        onClick={() => void handleSaveBrandingLogo()}
                        disabled={savingBranding}
                      >
                        {savingBranding ? 'Saving...' : 'Save Logo'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        icon={<RotateCcw className="w-4 h-4" />}
                        disabled={savingBranding}
                        onClick={handleDiscardBrandingChanges}
                      >
                        Discard
                      </Button>
                    </>
                  )}

                  {branding.logo_url && (
                    <Button
                      type="button"
                      variant="danger"
                      icon={<Trash2 className="w-4 h-4" />}
                      disabled={savingBranding}
                      onClick={() => setDeleteTarget({ kind: 'branding_logo' })}
                    >
                      Remove Logo
                    </Button>
                  )}
                </div>

                <p className="text-xs text-slate-200">
                  Supported formats: JPEG, PNG, WebP, GIF (max 5 MB). Includes interactive crop &amp; rotation before saving.
                </p>
              </Card>

              <Card className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-white">Live Website Header Preview</h2>
                  {(logoPreviewUrl || logoSizeInput !== branding.logo_size) && (
                    <Badge variant="warning">Unsaved Changes</Badge>
                  )}
                </div>

                <div className="space-y-3">
                  <div className="rounded-2xl glass-nav p-4 flex items-center justify-between gap-3">
                    <BrandLogo
                      variant="dark"
                      sizeOverride={logoSizeInput}
                      logoUrlOverride={logoPreviewUrl ?? branding.logo_url}
                    />
                    <span className="text-xs font-medium text-slate-200 shrink-0">Floating Top Bar</span>
                  </div>

                  <div className="rounded-2xl glass-navy p-5 flex items-center justify-between gap-3 text-white">
                    <BrandLogo
                      variant="dark"
                      sizeOverride={logoSizeInput}
                      logoUrlOverride={logoPreviewUrl ?? branding.logo_url}
                      titleClassName="text-lg font-bold tracking-tight text-white"
                    />
                    <span className="text-xs font-medium text-slate-200 shrink-0">Login Brand Panel</span>
                  </div>
                </div>
              </Card>
            </div>
          )}

          {/* H. LOGIN PAGE APPEARANCE */}
          {activeTab === 'appearance' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="space-y-5">
                <div>
                  <h2 className="text-lg font-semibold text-white">Login Page Appearance</h2>
                  <p className="text-sm text-slate-200 mt-1">
                    Upload or replace the display photo shown on the Team Connect sign-in page. Stored in the dedicated public assets bucket, separate from member profile photos.
                  </p>
                </div>

                <input
                  ref={loginPhotoInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="sr-only"
                  aria-label="Choose login page display photo"
                  disabled={savingAppearance}
                  onChange={handleSelectLoginPhoto}
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <Button
                    type="button"
                    icon={<Upload className="w-4 h-4" />}
                    disabled={savingAppearance}
                    onClick={() => loginPhotoInputRef.current?.click()}
                  >
                    {appearance.display_image_url || loginPreviewUrl
                      ? 'Replace Display Photo'
                      : 'Choose Display Photo'}
                  </Button>

                  {loginPreviewFile && (
                    <>
                      <Button
                        type="button"
                        variant="aqua"
                        onClick={() => void handleSaveLoginAppearance()}
                        disabled={savingAppearance}
                      >
                        {savingAppearance ? 'Saving...' : 'Save Display Photo'}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        icon={<RotateCcw className="w-4 h-4" />}
                        disabled={savingAppearance}
                        onClick={handleDiscardLoginPhotoPreview}
                      >
                        Discard
                      </Button>
                    </>
                  )}

                  {appearance.display_image_url && (
                    <Button
                      type="button"
                      variant="danger"
                      icon={<Trash2 className="w-4 h-4" />}
                      disabled={savingAppearance}
                      onClick={() => setDeleteTarget({ kind: 'login_photo' })}
                    >
                      Remove Photo
                    </Button>
                  )}
                </div>

                <p className="text-xs text-slate-200">
                  Supported formats: JPEG, PNG, WebP, GIF (max 5 MB). Includes interactive crop &amp; rotation before saving.
                </p>
              </Card>

              <Card className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-white">Login Page Preview</h2>
                  {loginPreviewUrl && <Badge variant="warning">Unsaved Preview</Badge>}
                </div>
                <div className="rounded-2xl overflow-hidden border border-white/25 glass-navy text-white p-5 space-y-4">
                  <BrandLogo
                    variant="dark"
                    maxSize={36}
                    titleClassName="font-bold text-sm text-white"
                  />
                  {(loginPreviewUrl || appearance.display_image_url) ? (
                    <LoginDisplayPhotoFrame
                      src={loginPreviewUrl || appearance.display_image_url || ''}
                      alt="Login appearance preview"
                      compact
                    />
                  ) : (
                    <div className="w-full aspect-video rounded-xl border border-dashed border-white/25 bg-white/[0.04] flex flex-col items-center justify-center text-slate-200 text-xs">
                      <ImageIcon className="w-8 h-8 mb-2 opacity-75" />
                      No custom display photo configured
                    </div>
                  )}
                  <p className="text-xs text-slate-200">
                    Manage teams, projects, and member collaboration in one place.
                  </p>
                </div>
              </Card>
            </div>
          )}

          {/* H. GROUP CHAT MODERATION & ADMIN SECURITY */}
          {activeTab === 'moderation' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <GroupChatPanel />
              </div>
              <div className="space-y-6">
                <Card className="h-fit space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-5 h-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold text-white">Admin Password</h2>
                </div>
                <form onSubmit={handleUpdateAdminPassword} className="space-y-3.5">
                  <div>
                    <label htmlFor="adminNewPw" className="block text-sm font-medium text-slate-100 mb-1">
                      New Password
                    </label>
                    <div className="relative">
                      <input
                        id="adminNewPw"
                        type={showAdminPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        minLength={6}
                        required
                        disabled={savingPassword}
                        value={newAdminPassword}
                        onChange={(e) => setNewAdminPassword(e.target.value)}
                        placeholder="Min. 6 characters"
                        className="input-field pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPassword((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                        aria-label={showAdminPassword ? 'Hide password' : 'Show password'}
                      >
                        {showAdminPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="adminConfirmPw" className="block text-sm font-medium text-slate-100 mb-1">
                      Confirm Password
                    </label>
                    <input
                      id="adminConfirmPw"
                      type={showAdminPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      minLength={6}
                      required
                      disabled={savingPassword}
                      value={confirmAdminPassword}
                      onChange={(e) => setConfirmAdminPassword(e.target.value)}
                      placeholder="Re-enter new password"
                      className="input-field"
                    />
                  </div>
                  {confirmAdminPassword && newAdminPassword !== confirmAdminPassword && (
                    <p role="status" className="text-xs text-rose-200 font-medium">
                      Passwords do not match yet.
                    </p>
                  )}
                  <Button
                    type="submit"
                    className="w-full"
                    disabled={
                      savingPassword ||
                      newAdminPassword.length < 6 ||
                      newAdminPassword !== confirmAdminPassword
                    }
                  >
                    {savingPassword ? 'Updating...' : 'Update Password'}
                  </Button>
                </form>
              </Card>

              {/* Chat Backup Management Card */}
              <Card className="h-fit space-y-4">
                <div className="flex items-center gap-2">
                  <Archive className="w-5 h-5 text-cyan-200" />
                  <h2 className="text-lg font-semibold text-white">Chat Backups</h2>
                </div>
                <p className="text-xs text-slate-200">
                  Automatic 24-hour backups with rolling 7-day retention for All Members Group and Private Messages.
                </p>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span>Schedule:</span>
                    <span className="text-white font-medium">Daily at 02:00 UTC</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Retention Policy:</span>
                    <span className="text-emerald-300 font-medium">7 Days Rolling</span>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="aqua"
                  className="w-full"
                  icon={<Archive className="w-4 h-4" />}
                  onClick={() => setChatBackupModalOpen(true)}
                >
                  Manage &amp; Restore Backups
                </Button>
              </Card>

              {/* WhatsApp Cancellation Notification Setting Card */}
              <Card className="h-fit space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Bell className="w-5 h-5 text-cyan-200 shrink-0" />
                    <h2 className="text-base font-semibold text-white leading-snug">
                      WhatsApp Cancellation Notification
                    </h2>
                  </div>
                  <Badge variant={whatsappCancellation.enabled ? 'success' : 'warning'}>
                    {whatsappCancellation.enabled ? 'ON' : 'OFF'}
                  </Badge>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">
                  When enabled, deleting a meeting automatically queues a WhatsApp{' '}
                  <span className="font-mono text-cyan-200">tc_meeting_cancelled</span>{' '}
                  notification for approved, opted-in invitees (excluding the host).
                </p>
                <div className="p-3 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-white">
                      Status: {whatsappCancellation.enabled ? 'ON' : 'OFF'}
                    </p>
                    <p className="text-[11px] text-slate-300">
                      {whatsappCancellation.enabled
                        ? 'Invitees will be notified when a meeting is deleted.'
                        : 'Deleting a meeting will not send WhatsApp alerts.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={whatsappCancellation.enabled}
                    aria-label="WhatsApp Cancellation Notification"
                    disabled={savingWhatsappSetting}
                    onClick={() => void handleToggleWhatsappCancellation()}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 disabled:opacity-50 ${
                      whatsappCancellation.enabled
                        ? 'bg-emerald-500/80 border-emerald-300/60'
                        : 'bg-white/15 border-white/25'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                        whatsappCancellation.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>
              </Card>
            </div>
          </div>
        )}

          {/* J. SEPARATE LOGIN HISTORY */}
          {activeTab === 'login-history' && <LoginHistorySection />}

          {/* J. SEPARATE ACTIVITY HISTORY */}
          {activeTab === 'activity-history' && <ActivityHistorySection />}
        </>
      )}

      {/* Member Create / Edit Modal */}
      <Modal
        isOpen={memberModalOpen}
        onClose={() => setMemberModalOpen(false)}
        title={editingMember ? 'Edit Member' : 'Add New Member'}
        subtitle={
          editingMember
            ? 'Update member details, Member ID, status, and assignments.'
            : 'Create an authenticated member account with a custom Member ID.'
        }
        maxWidth="xl"
        isSubmitting={savingMember}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              {editingMember &&
                editingMember.id !== user?.id &&
                editingMember.auth_role !== 'admin' && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={savingMember}
                    icon={<KeyRound className="w-3.5 h-3.5" />}
                    onClick={() => {
                      const target = editingMember
                      setMemberModalOpen(false)
                      setPasswordResetTarget({
                        id: target.id,
                        member_id: target.member_id,
                        full_name: target.full_name,
                        display_name: target.display_name,
                        email: target.email,
                        auth_role: target.auth_role,
                      })
                    }}
                  >
                    Reset Member Password
                  </Button>
                )}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={savingMember}
                onClick={() => setMemberModalOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form="admin-member-form"
                loading={savingMember}
                loadingText="Saving..."
                success={memberSuccess}
                successText="Saved!"
              >
                {editingMember ? 'Save Changes' : 'Create Member'}
              </Button>
            </div>
          </div>
        }
      >
        <form id="admin-member-form" onSubmit={handleSaveMember} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Member ID *</label>
              <input
                type="text"
                required
                maxLength={5}
                value={mMemberId}
                onChange={(e) =>
                  setMMemberId(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5))
                }
                placeholder="TC001"
                className="input-field uppercase"
              />
              <p className="text-[11px] text-slate-200 mt-1">
                TC followed by 3 digits (e.g., TC001, TC002)
              </p>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">
                Account Status
              </label>
              {(() => {
                const liveMember = editingMember
                  ? (members.find((m) => m.id === editingMember.id) ?? editingMember)
                  : null
                const currentStatus: ApprovalStatus = liveMember
                  ? liveMember.approval_status
                  : 'approved'
                return (
                  <div className="rounded-2xl border border-white/25 bg-white/[0.06] px-3.5 py-2.5 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant={statusBadgeVariant[currentStatus]}>
                        {statusLabelMap[currentStatus]}
                      </Badge>
                      <span className="text-[11px] font-medium text-cyan-200">
                        Automatic Workflow
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-200 leading-snug">
                      {liveMember
                        ? 'Read-only status from Supabase profile. Use Approve, Reject, Deactivate, or Activate actions to transition status.'
                        : 'New member accounts are automatically approved upon creation.'}
                    </p>
                  </div>
                )
              })()}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={mFullName}
                onChange={(e) => setMFullName(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Email *</label>
              <input
                type="email"
                required={!editingMember}
                value={mEmail}
                onChange={(e) => setMEmail(e.target.value)}
                className="input-field"
              />
            </div>
          </div>

          {!editingMember && (
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">
                Initial Password *
              </label>
              <input
                type="password"
                required
                value={mPassword}
                onChange={(e) => setMPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="input-field"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Department</label>
              <input
                type="text"
                value={mDepartment}
                onChange={(e) => setMDepartment(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Job Title</label>
              <input
                type="text"
                value={mJobTitle}
                onChange={(e) => setMJobTitle(e.target.value)}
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
              value={mSkills}
              onChange={(e) => setMSkills(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">
              Responsibilities
            </label>
            <textarea
              rows={2}
              value={mResponsibilities}
              onChange={(e) => setMResponsibilities(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Biography</label>
            <textarea
              rows={2}
              value={mBio}
              onChange={(e) => setMBio(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">GitHub URL</label>
              <input
                type="url"
                value={mGithubUrl}
                onChange={(e) => setMGithubUrl(e.target.value)}
                placeholder="https://github.com/username"
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">LinkedIn URL</label>
              <input
                type="url"
                value={mLinkedinUrl}
                onChange={(e) => setMLinkedinUrl(e.target.value)}
                placeholder="https://www.linkedin.com/in/username"
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="border border-white/20 bg-white/10 rounded-2xl p-3">
              <p className="text-xs font-semibold text-cyan-200 mb-2">
                Assigned Team (1 team max)
              </p>
              <select
                value={mTeamIds[0] ?? ''}
                onChange={(e) => setMTeamIds(e.target.value ? [e.target.value] : [])}
                className="input-field py-2 text-xs"
              >
                <option value="">No team assigned</option>
                {teams.map((t) => {
                  const alreadyInTeam = editingMember
                    ? editingMember.teams.some((et) => et.id === t.id)
                    : false
                  const disabled = !alreadyInTeam && (t.isFull || !t.is_active)
                  return (
                    <option key={t.id} value={t.id} disabled={disabled}>
                      {t.name} ({t.memberCount}/{t.max_members})
                      {!t.is_active ? ' — Inactive' : t.isFull ? ' — Full' : ''}
                    </option>
                  )
                })}
              </select>
            </div>

            <div className="border border-white/20 bg-white/10 rounded-2xl p-3">
              <p className="text-xs font-semibold text-cyan-200 mb-2">Organizational Roles</p>
              <div className="max-h-32 overflow-y-auto space-y-1.5">
                {roles.map((r) => (
                  <label key={r.id} className="flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mRoleIds.includes(r.id)}
                      onChange={() => toggleInList(mRoleIds, r.id, setMRoleIds)}
                      className="accent-violet-400"
                    />
                    {r.name}
                  </label>
                ))}
              </div>
            </div>

            <div className="border border-white/20 bg-white/10 rounded-2xl p-3">
              <p className="text-xs font-semibold text-cyan-200 mb-2">Projects</p>
              <div className="max-h-32 overflow-y-auto space-y-1.5">
                {projects.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-xs text-white cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mProjectIds.includes(p.id)}
                      onChange={() => toggleInList(mProjectIds, p.id, setMProjectIds)}
                      className="accent-violet-400"
                    />
                    {p.name}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Team Create / Edit Modal */}
      <Modal
        isOpen={teamModalOpen}
        onClose={() => setTeamModalOpen(false)}
        title={editingTeam ? 'Edit Team' : 'Create Team'}
        subtitle="Manage team details, photo, assigned members (max 5), and team leader."
        isSubmitting={savingTeam}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={savingTeam}
              onClick={() => setTeamModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-team-form"
              loading={savingTeam}
              loadingText="Saving..."
              success={teamSuccess}
              successText="Saved!"
              disabled={!tName.trim()}
            >
              Save Team
            </Button>
          </div>
        }
      >
        <form id="admin-team-form" onSubmit={handleSaveTeam} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Team Name *</label>
            <input
              type="text"
              required
              value={tName}
              onChange={(e) => setTName(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Description</label>
            <textarea
              rows={2}
              value={tDesc}
              onChange={(e) => setTDesc(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div className="glass-subcard p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-slate-100">Team Photo</span>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-white/30 bg-white/14 hover:bg-white/24 text-xs font-medium text-white cursor-pointer">
                  <Camera className="w-3.5 h-3.5" />
                  {(tPhotoPreview || (!tRemoveExistingPhoto && editingTeam?.photo_url))
                    ? 'Change Photo'
                    : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="sr-only"
                    onChange={handleSelectTeamPhotoForCrop}
                  />
                </label>
                {(tPhotoPreview || (!tRemoveExistingPhoto && editingTeam?.photo_url)) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={() => {
                      setTPhotoFile(null)
                      setTPhotoPreview(null)
                      setTRemoveExistingPhoto(true)
                    }}
                  >
                    Remove
                  </Button>
                )}
              </div>
            </div>
            {(tPhotoPreview || (!tRemoveExistingPhoto && editingTeam?.photo_url)) && (
              <img
                src={tPhotoPreview || editingTeam?.photo_url || ''}
                alt="Team preview"
                className="w-full h-32 object-cover rounded-xl border border-white/30"
              />
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <p className="text-sm font-medium text-slate-100">
                Members ({tMemberIds.length}/{MAX_TEAM_CAPACITY})
              </p>
              <span className="text-xs text-cyan-200 tabular-nums">
                {MAX_TEAM_CAPACITY - tMemberIds.length} space(s) left
              </span>
            </div>
            {tMemberIds.length < TARGET_MIN_TEAM_CAPACITY && (
              <p className="text-xs text-amber-300 mb-2">
                Advisory: Target minimum is 4 members (teams can remain temporarily below 4 during assignment).
              </p>
            )}
            <div className="max-h-40 overflow-y-auto border border-white/20 bg-white/10 rounded-2xl p-3 space-y-2">
              {approvedMembers.map((m) => {
                const checked = tMemberIds.includes(m.id)
                const otherTeam = m.teams.find((t) => t.id !== editingTeam?.id)
                const inactiveAddBlocked = editingTeam ? !editingTeam.is_active && !checked : false
                const disabled =
                  (!checked && tMemberIds.length >= MAX_TEAM_CAPACITY) ||
                  Boolean(otherTeam) ||
                  inactiveAddBlocked
                return (
                  <label
                    key={m.id}
                    className={`flex items-center justify-between gap-2 text-sm ${
                      disabled ? 'text-slate-400 cursor-not-allowed' : 'text-white cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={disabled}
                        onChange={() => toggleTeamModalMember(m.id)}
                        className="accent-violet-400"
                      />
                      <span className="truncate">
                        {m.full_name || m.member_id} ({m.member_id})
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
            <label className="block text-sm font-medium text-slate-100 mb-1">Team Leader</label>
            <select
              value={tLeaderId}
              onChange={(e) => setTLeaderId(e.target.value)}
              className="input-field"
            >
              <option value="">Unassigned</option>
              {approvedMembers
                .filter((m) => tMemberIds.includes(m.id))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.member_id} ({m.member_id})
                  </option>
                ))}
            </select>
            <p className="text-[11px] text-slate-200 mt-1">
              Only assigned members of this team can be appointed as Team Leader.
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">
              Leader Responsibilities
            </label>
            <textarea
              rows={2}
              value={tLeaderResp}
              onChange={(e) => setTLeaderResp(e.target.value)}
              className="input-field resize-none"
            />
          </div>
        </form>
      </Modal>

      {/* Dedicated Assign Members to Team Modal */}
      <Modal
        isOpen={Boolean(assignTeamTarget)}
        onClose={() => setAssignTeamTarget(null)}
        title={`Assign Members — ${assignTeamTarget?.name ?? ''}`}
        subtitle={`Select up to ${assignTeamTarget?.max_members ?? MAX_TEAM_CAPACITY} members (including team leader).`}
        isSubmitting={assigningTeamMembers}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={assigningTeamMembers}
              onClick={() => setAssignTeamTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-assign-team-form"
              loading={assigningTeamMembers}
              loadingText="Assigning..."
              success={assignSuccess}
              successText="Assigned!"
            >
              Assign Members
            </Button>
          </div>
        }
      >
        <form id="admin-assign-team-form" onSubmit={handleAssignTeamMembersSubmit} className="space-y-4">
          <div className="flex items-center justify-between text-xs font-medium text-cyan-200">
            <span>
              Selected: {assignTeamMemberIds.length}/
              {assignTeamTarget?.max_members ?? MAX_TEAM_CAPACITY}
            </span>
            <span>
              {assignTeamMemberIds.length >= (assignTeamTarget?.max_members ?? MAX_TEAM_CAPACITY)
                ? 'Team Full (5/5)'
                : `${
                    (assignTeamTarget?.max_members ?? MAX_TEAM_CAPACITY) -
                    assignTeamMemberIds.length
                  } space(s) available`}
            </span>
          </div>
          {assignTeamMemberIds.length < TARGET_MIN_TEAM_CAPACITY && (
            <p className="text-xs text-amber-300">
              Advisory: Target minimum is 4 members (teams can remain temporarily below 4 during assignment).
            </p>
          )}
          {assignTeamTarget && !assignTeamTarget.is_active && (
            <div className="p-3 rounded-2xl bg-amber-500/20 border border-amber-300/40 text-xs text-amber-100">
              This team is inactive. You can remove existing members, or activate the team first to add new members.
            </div>
          )}
          <div className="max-h-64 overflow-y-auto border border-white/20 bg-white/10 rounded-2xl p-3 space-y-2">
            {approvedMembers.map((m) => {
              const checked = assignTeamMemberIds.includes(m.id)
              const isLeader = assignTeamTarget?.leader_id === m.id
              const otherTeam = m.teams.find((t) => t.id !== assignTeamTarget?.id)
              const maxAllowed = assignTeamTarget?.max_members ?? MAX_TEAM_CAPACITY
              const inactiveAddBlocked = assignTeamTarget
                ? !assignTeamTarget.is_active && !checked
                : false
              const disabled =
                (!checked && assignTeamMemberIds.length >= maxAllowed) ||
                isLeader ||
                Boolean(otherTeam) ||
                inactiveAddBlocked
              return (
                <label
                  key={m.id}
                  className={`flex items-center justify-between gap-2 text-sm ${
                    disabled && !checked
                      ? 'text-slate-400 cursor-not-allowed'
                      : 'text-white cursor-pointer'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => toggleAssignTeamMember(m.id)}
                      className="accent-violet-400"
                    />
                    <span className="truncate">
                      {m.full_name || m.member_id} ({m.member_id})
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
            Duplicate assignments are prevented automatically. Active team leaders stay assigned until reassigned.
          </p>
        </form>
      </Modal>

      {/* Project Create / Edit Modal */}
      <Modal
        isOpen={projectModalOpen}
        onClose={() => setProjectModalOpen(false)}
        title={editingProject ? 'Edit Project' : 'Add Project'}
        maxWidth="xl"
        isSubmitting={savingProject}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={savingProject}
              onClick={() => setProjectModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-project-form"
              disabled={savingProject || !pName.trim()}
              loading={savingProject}
              loadingText="Saving..."
              success={projectSuccess}
              successText="Saved!"
            >
              Save Project
            </Button>
          </div>
        }
      >
        <form id="admin-project-form" onSubmit={handleSaveProject} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Project Name *</label>
              <input
                type="text"
                required
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Status</label>
              <select
                value={pStatus}
                onChange={(e) => setPStatus(e.target.value as ProjectStatus)}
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
            <label className="block text-sm font-medium text-slate-100 mb-1">Description</label>
            <textarea
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              className="input-field resize-none"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-100 mb-1">Assigned Team</label>
              <select
                value={pTeamId}
                onChange={(e) => setPTeamId(e.target.value)}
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
              <label className="block text-sm font-medium text-slate-100 mb-1">Project Leader</label>
              <select
                value={pLeaderId}
                onChange={(e) => setPLeaderId(e.target.value)}
                className="input-field"
              >
                <option value="">Unassigned</option>
                {approvedMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.full_name || m.member_id} ({m.member_id})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-100 mb-1">Start Date</label>
              <input
                type="date"
                value={pStartDate}
                onChange={(e) => setPStartDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-100 mb-1">
                Expected Completion
              </label>
              <input
                type="date"
                value={pExpectedDate}
                onChange={(e) => setPExpectedDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-100 mb-1">
                Actual Completion
              </label>
              <input
                type="date"
                value={pActualDate}
                onChange={(e) => setPActualDate(e.target.value)}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-100 mb-1">Progress %</label>
              <input
                type="number"
                min={0}
                max={100}
                value={pStatus === 'completed' ? 100 : pProgress}
                onChange={(e) => setPProgress(Number(e.target.value))}
                disabled={pStatus === 'completed'}
                className="input-field"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Final Outcome</label>
            <input
              type="text"
              value={pOutcome}
              onChange={(e) => setPOutcome(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-100 mb-2">Project Members</p>
            <div className="max-h-36 overflow-y-auto border border-white/20 bg-white/10 rounded-2xl p-3 space-y-2">
              {approvedMembers.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pMemberIds.includes(m.id)}
                    onChange={() => toggleInList(pMemberIds, m.id, setPMemberIds)}
                    className="accent-violet-400"
                  />
                  {m.full_name || m.member_id} ({m.member_id})
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* Role Create / Edit Modal */}
      <Modal
        isOpen={roleModalOpen}
        onClose={() => setRoleModalOpen(false)}
        title={editingRole ? 'Edit Organizational Role' : 'Create Organizational Role'}
        isSubmitting={savingRole}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              disabled={savingRole}
              onClick={() => setRoleModalOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="admin-role-form"
              disabled={savingRole || !rName.trim()}
              loading={savingRole}
              loadingText="Saving..."
              success={roleSuccess}
              successText="Saved!"
            >
              Save Role
            </Button>
          </div>
        }
      >
        <form id="admin-role-form" onSubmit={handleSaveRole} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Role Name *</label>
            <input
              type="text"
              required
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              className="input-field"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Description</label>
            <textarea
              rows={2}
              value={rDesc}
              onChange={(e) => setRDesc(e.target.value)}
              className="input-field resize-none"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-100 mb-1">Responsibilities</label>
            <textarea
              rows={2}
              value={rResp}
              onChange={(e) => setRResp(e.target.value)}
              className="input-field resize-none"
            />
          </div>
          <div>
            <p className="text-sm font-medium text-slate-100 mb-2">Assign Members</p>
            <div className="max-h-40 overflow-y-auto border border-white/20 bg-white/10 rounded-2xl p-3 space-y-2">
              {approvedMembers.map((m) => (
                <label key={m.id} className="flex items-center gap-2 text-sm text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rMemberIds.includes(m.id)}
                    onChange={() => toggleInList(rMemberIds, m.id, setRMemberIds)}
                    className="accent-violet-400"
                  />
                  {m.full_name || m.member_id} ({m.member_id})
                </label>
              ))}
            </div>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={confirmDialogMeta.title}
        recordLabel={confirmDialogMeta.label}
        description={confirmDialogMeta.desc}
        loading={deleting}
      />

      {/* Shared Image Crop & Rotation Editor */}
      <ImageCropModal
        isOpen={Boolean(cropTask)}
        file={cropTask?.file ?? null}
        title={
          cropTask?.kind === 'member_avatar'
            ? `Crop & Rotate Photo — ${cropTask.member.full_name || cropTask.member.member_id}`
            : cropTask?.kind === 'team_photo'
              ? 'Crop & Rotate Team Photo'
              : cropTask?.kind === 'branding_logo'
                ? 'Crop & Rotate Team Connect Logo'
                : 'Crop & Rotate Login Display Photo'
        }
        shape={cropTask?.kind === 'member_avatar' ? 'round' : 'rect'}
        aspect={
          cropTask?.kind === 'team_photo' || cropTask?.kind === 'login_photo'
            ? 16 / 9
            : 1
        }
        fitMode={cropTask?.kind === 'login_photo' ? 'contain' : 'cover'}
        maxBytes={cropTask?.kind === 'member_avatar' ? 2 * 1024 * 1024 : 5 * 1024 * 1024}
        outputWidth={
          cropTask?.kind === 'member_avatar' || cropTask?.kind === 'branding_logo' ? 512 : 1080
        }
        onCancel={() => setCropTask(null)}
        onConfirm={(editedFile, previewUrl) => void handleCropConfirmed(editedFile, previewUrl)}
      />

      {/* Admin Member Password Management Modal */}
      <ResetMemberPasswordModal
        isOpen={Boolean(passwordResetTarget)}
        onClose={() => setPasswordResetTarget(null)}
        member={passwordResetTarget}
        onSuccess={(msg) => {
          setError(null)
          setSuccess(msg)
        }}
      />

      {/* Admin Chat Backup Modal */}
      <ChatBackupModal
        isOpen={chatBackupModalOpen}
        onClose={() => setChatBackupModalOpen(false)}
      />
    </div>
  )
}
