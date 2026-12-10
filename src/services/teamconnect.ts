import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import { buildWhatsAppReminderMessage } from '../utils/validation'
import type { UserRole } from '../types/auth'
import type {
  ActivityLog,
  ActivityLogEntry,
  ApprovalStatus,
  AuditCleanupJob,
  AuditCleanupJobName,
  ChatBackupSummary,
  EventRecord,
  EventReminder,
  EventReminderType,
  EventWithReminders,
  GroupMessage,
  GroupMessageWithSender,
  HistoryCategory,
  HistoryDeletionAudit,
  HistoryDeletionScope,
  InAppNotification,
  LoginAppearanceSetting,
  LoginHistoryEntry,
  LoginHistoryRecord,
  MemberDirectoryItem,
  NotificationPreferences,
  OrganizationalRole,
  PrivateConversationSummary,
  PrivateDetails,
  PrivateMessage,
  PrivateMessageAuditItem,
  Profile,
  Project,
  ProjectStatus,
  ProjectSummary,
  PublicTeamOption,
  RoleSummary,
  Team,
  TeamSummary,
  UserChatBackupExport,
  WebsiteBrandingSetting,
  WhatsAppCancellationSetting,
  WorkspaceCapacityInfo,
} from '../types/database'

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
])

export function validateImageFile(file: File, maxBytes = 2 * 1024 * 1024): string | null {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    return 'Please select a valid image file (JPEG, PNG, WebP, or GIF).'
  }
  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10
    return `Image size must be ${maxMb} MB or smaller.`
  }
  return null
}

// In-memory cache for resolved avatar signed URLs with 24-hour expiration tracking
const avatarSignedUrlCache = new Map<string, { url: string; expiresAt: number }>()

export async function resolveAvatarMap(
  rawValues: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const result = new Map<string, string>()
  const storagePathsToFetch: string[] = []
  const now = Date.now()

  for (const raw of rawValues) {
    if (!raw) continue
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      result.set(raw, raw)
      continue
    }

    // Check cache (refresh if within 5 minutes of expiring)
    const cached = avatarSignedUrlCache.get(raw)
    if (cached && cached.expiresAt > now + 300_000) {
      result.set(raw, cached.url)
      continue
    }

    if (!storagePathsToFetch.includes(raw)) {
      storagePathsToFetch.push(raw)
    }
  }

  if (storagePathsToFetch.length > 0) {
    try {
      // Create signed URLs valid for 24 hours (86,400 seconds)
      const { data } = await supabase.storage
        .from('member_avatars')
        .createSignedUrls(storagePathsToFetch, 86400)

      if (data && Array.isArray(data)) {
        data.forEach((item, index) => {
          const originalPath = storagePathsToFetch[index]
          if (item?.signedUrl) {
            if (originalPath) {
              result.set(originalPath, item.signedUrl)
              avatarSignedUrlCache.set(originalPath, {
                url: item.signedUrl,
                expiresAt: now + 86400 * 1000,
              })
            }
            if (item.path) {
              result.set(item.path, item.signedUrl)
            }
          }
        })
      }

      // For any paths not resolved via member_avatars, fallback to public avatars bucket
      for (const path of storagePathsToFetch) {
        if (!result.has(path)) {
          const { data: pubData } = supabase.storage.from('avatars').getPublicUrl(path)
          if (pubData?.publicUrl) {
            result.set(path, pubData.publicUrl)
            avatarSignedUrlCache.set(path, {
              url: pubData.publicUrl,
              expiresAt: now + 86400 * 1000,
            })
          }
        }
      }
    } catch {
      // Degrade cleanly to initials if storage resolution fails
    }
  }

  return result
}

function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()%*\\]/g, ' ').trim()
}

async function callEdgeFunctionWithSession<T>(
  functionName: string,
  accessToken: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

  const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify(payload),
  })

  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>
  if (!response.ok) {
    throw new Error(
      typeof json.error === 'string' ? json.error : 'Administrator operation failed.',
    )
  }
  return json as T
}

async function callAdminMemberFunction<T>(
  accessToken: string,
  payload: Record<string, unknown>,
): Promise<T> {
  return callEdgeFunctionWithSession<T>('admin-manage-member', accessToken, payload)
}

async function callAdminEdgeWithSession<T>(
  functionName: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const { data: sessionData, error } = await supabase.auth.getSession()
  const token = sessionData.session?.access_token
  if (error || !token) {
    throw new Error('Administrator session expired. Please sign in again.')
  }
  return callEdgeFunctionWithSession<T>(functionName, token, payload)
}

export async function fetchAdminMemberEmails(
  accessToken: string,
): Promise<Record<string, string>> {
  const data = await callAdminMemberFunction<{ emails?: Record<string, string> }>(
    accessToken,
    { action: 'list_emails' },
  )
  return data.emails ?? {}
}

export async function adminCreateMember(
  accessToken: string,
  payload: {
    memberId: string
    email: string
    password: string
    fullName: string
    displayName?: string
    department: string
    jobTitle: string
    skills: string[]
    bio: string
    responsibilities: string
    githubUrl?: string
    linkedinUrl?: string
    teamIds: string[]
    roleIds: string[]
    projectIds: string[]
  },
): Promise<{ userId: string; memberId: string }> {
  return callAdminMemberFunction<{ userId: string; memberId: string }>(accessToken, {
    action: 'create_member',
    ...payload,
  })
}

export async function adminUpdateMember(
  accessToken: string,
  payload: {
    targetUserId: string
    memberId: string
    email?: string
    fullName: string
    displayName?: string
    department: string
    jobTitle: string
    skills: string[]
    bio: string
    responsibilities: string
    githubUrl?: string
    linkedinUrl?: string
    teamIds?: string[]
    roleIds?: string[]
    projectIds?: string[]
  },
): Promise<void> {
  await callAdminMemberFunction(accessToken, {
    action: 'update_member',
    ...payload,
  })
}

export async function adminDeleteMember(
  accessToken: string,
  targetUserId: string,
): Promise<void> {
  await callAdminMemberFunction(accessToken, {
    action: 'delete_member',
    targetUserId,
  })
}

export async function fetchMemberDirectory(options?: {
  includeAllStatuses?: boolean
  includeAuthRoles?: boolean
  adminAccessToken?: string
}): Promise<MemberDirectoryItem[]> {
  let profileQuery = supabase
    .from('profiles')
    .select('*')
    .order('full_name', { ascending: true })

  if (!options?.includeAllStatuses) {
    profileQuery = profileQuery.eq('approval_status', 'approved')
  }

  const [
    profilesRes,
    teamsRes,
    teamMembersRes,
    rolesRes,
    memberRolesRes,
    projectsRes,
    projectMembersRes,
    userRolesRes,
    emailsMap,
  ] = await Promise.all([
    profileQuery,
    supabase.from('teams').select('id, name'),
    supabase.from('team_members').select('team_id, user_id'),
    supabase.from('roles').select('id, name'),
    supabase.from('member_roles').select('user_id, role_id'),
    supabase.from('projects').select('id, name'),
    supabase.from('project_members').select('project_id, user_id'),
    options?.includeAuthRoles
      ? supabase.from('user_roles').select('user_id, role')
      : Promise.resolve({ data: null, error: null }),
    options?.adminAccessToken
      ? fetchAdminMemberEmails(options.adminAccessToken).catch(() => ({} as Record<string, string>))
      : Promise.resolve({} as Record<string, string>),
  ])

  if (profilesRes.error) {
    throw new Error(profilesRes.error.message)
  }

  const profiles = (profilesRes.data ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))

  const teamMap = new Map<string, { id: string; name: string }>()
  for (const t of teamsRes.data ?? []) {
    teamMap.set(t.id, { id: t.id, name: t.name })
  }

  const roleMap = new Map<string, { id: string; name: string }>()
  for (const r of rolesRes.data ?? []) {
    roleMap.set(r.id, { id: r.id, name: r.name })
  }

  const projectMap = new Map<string, { id: string; name: string }>()
  for (const p of projectsRes.data ?? []) {
    projectMap.set(p.id, { id: p.id, name: p.name })
  }

  const userTeamsMap = new Map<string, Array<{ id: string; name: string }>>()
  for (const tm of teamMembersRes.data ?? []) {
    const team = teamMap.get(tm.team_id)
    if (!team) continue
    const list = userTeamsMap.get(tm.user_id) ?? []
    list.push(team)
    userTeamsMap.set(tm.user_id, list)
  }

  const userOrgRolesMap = new Map<string, Array<{ id: string; name: string }>>()
  for (const mr of memberRolesRes.data ?? []) {
    const role = roleMap.get(mr.role_id)
    if (!role) continue
    const list = userOrgRolesMap.get(mr.user_id) ?? []
    list.push(role)
    userOrgRolesMap.set(mr.user_id, list)
  }

  const userProjectsMap = new Map<string, Array<{ id: string; name: string }>>()
  for (const pm of projectMembersRes.data ?? []) {
    const proj = projectMap.get(pm.project_id)
    if (!proj) continue
    const list = userProjectsMap.get(pm.user_id) ?? []
    list.push(proj)
    userProjectsMap.set(pm.user_id, list)
  }

  const authRoleMap = new Map<string, UserRole>()
  for (const ur of userRolesRes.data ?? []) {
    if (ur.role === 'admin' || ur.role === 'member') {
      authRoleMap.set(ur.user_id, ur.role)
    }
  }

  return profiles.map((profile) => ({
    ...profile,
    skills: Array.isArray(profile.skills) ? profile.skills : [],
    resolved_avatar_url: profile.avatar_url ? (avatarMap.get(profile.avatar_url) ?? null) : null,
    teams: userTeamsMap.get(profile.id) ?? [],
    roles: userOrgRolesMap.get(profile.id) ?? [],
    projects: userProjectsMap.get(profile.id) ?? [],
    email: emailsMap[profile.id],
    auth_role: authRoleMap.get(profile.id),
  }))
}

export interface MemberDetailData {
  profile: Profile
  resolvedAvatarUrl: string | null
  teams: Team[]
  roles: OrganizationalRole[]
  projects: Project[]
  privateDetails: PrivateDetails | null
  authRole: UserRole | null
  email?: string
}

export async function fetchMemberDetail(
  targetUserId: string,
  canViewPrivate: boolean,
  isAdminViewer: boolean,
  adminAccessToken?: string,
): Promise<MemberDetailData | null> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', targetUserId)
    .maybeSingle()

  if (profileError) {
    throw new Error(profileError.message)
  }
  if (!profile) {
    return null
  }

  const [
    teamMembersRes,
    memberRolesRes,
    projectMembersRes,
    privateDetailsRes,
    userRoleRes,
    avatarMap,
    emailsMap,
  ] = await Promise.all([
    supabase.from('team_members').select('team_id').eq('user_id', targetUserId),
    supabase.from('member_roles').select('role_id').eq('user_id', targetUserId),
    supabase.from('project_members').select('project_id').eq('user_id', targetUserId),
    canViewPrivate
      ? supabase.from('private_details').select('*').eq('user_id', targetUserId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    isAdminViewer || canViewPrivate
      ? supabase.from('user_roles').select('role').eq('user_id', targetUserId).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    resolveAvatarMap([(profile as Profile).avatar_url]),
    isAdminViewer && adminAccessToken
      ? fetchAdminMemberEmails(adminAccessToken).catch(() => ({} as Record<string, string>))
      : Promise.resolve({} as Record<string, string>),
  ])

  const teamIds = (teamMembersRes.data ?? []).map((tm) => tm.team_id)
  const roleIds = (memberRolesRes.data ?? []).map((mr) => mr.role_id)
  const projectIds = (projectMembersRes.data ?? []).map((pm) => pm.project_id)

  const [teamsRes, rolesRes, ledTeamsRes, projectsRes, ledProjectsRes] = await Promise.all([
    teamIds.length > 0
      ? supabase.from('teams').select('*').in('id', teamIds)
      : Promise.resolve({ data: [] as Team[], error: null }),
    roleIds.length > 0
      ? supabase.from('roles').select('*').in('id', roleIds)
      : Promise.resolve({ data: [] as OrganizationalRole[], error: null }),
    supabase.from('teams').select('*').eq('leader_id', targetUserId),
    projectIds.length > 0
      ? supabase.from('projects').select('*').in('id', projectIds)
      : Promise.resolve({ data: [] as Project[], error: null }),
    supabase.from('projects').select('*').eq('leader_id', targetUserId),
  ])

  const mergedTeamsMap = new Map<string, Team>()
  for (const t of [...((teamsRes.data ?? []) as Team[]), ...((ledTeamsRes.data ?? []) as Team[])]) {
    mergedTeamsMap.set(t.id, t)
  }

  const mergedProjectsMap = new Map<string, Project>()
  for (const p of [
    ...((projectsRes.data ?? []) as Project[]),
    ...((ledProjectsRes.data ?? []) as Project[]),
  ]) {
    mergedProjectsMap.set(p.id, p)
  }

  const rawAuthRole = userRoleRes.data?.role
  const authRole: UserRole | null =
    rawAuthRole === 'admin' || rawAuthRole === 'member' ? rawAuthRole : null

  return {
    profile: {
      ...(profile as Profile),
      skills: Array.isArray(profile.skills) ? profile.skills : [],
    },
    resolvedAvatarUrl: profile.avatar_url ? (avatarMap.get(profile.avatar_url) ?? null) : null,
    teams: Array.from(mergedTeamsMap.values()),
    roles: (rolesRes.data ?? []) as OrganizationalRole[],
    projects: Array.from(mergedProjectsMap.values()),
    privateDetails: canViewPrivate ? ((privateDetailsRes.data ?? null) as PrivateDetails | null) : null,
    authRole,
    email: emailsMap[targetUserId],
  }
}

export async function updateMemberApprovalStatus(
  _adminUserId: string,
  targetUserId: string,
  status: ApprovalStatus,
  _memberName: string,
): Promise<void> {
  void _memberName
  const { error } = await supabase
    .from('profiles')
    .update({
      approval_status: status,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetUserId)

  if (error) {
    throw new Error(error.message)
  }
}

export async function updatePermittedProfile(
  userId: string,
  payload: {
    full_name: string
    display_name: string | null
    department: string | null
    job_title: string | null
    skills: string[]
    bio: string | null
    responsibilities: string | null
    whatsapp_opt_in?: boolean
  },
): Promise<void> {
  const updateData: Record<string, unknown> = {
    full_name: payload.full_name.trim(),
    display_name: payload.display_name?.trim() || null,
    department: payload.department?.trim() || null,
    job_title: payload.job_title?.trim() || null,
    skills: payload.skills,
    bio: payload.bio?.trim() || null,
    responsibilities: payload.responsibilities?.trim() || null,
    updated_at: new Date().toISOString(),
  }

  if (typeof payload.whatsapp_opt_in === 'boolean') {
    updateData.whatsapp_opt_in = payload.whatsapp_opt_in
  }

  const { error } = await supabase
    .from('profiles')
    .update(updateData)
    .eq('id', userId)

  if (error) {
    throw new Error(error.message)
  }
}

export async function upsertPrivateDetails(
  userId: string,
  payload: {
    phone: string | null
    date_of_birth: string | null
    address: string | null
  },
): Promise<void> {
  const { error } = await supabase.from('private_details').upsert(
    {
      user_id: userId,
      phone: payload.phone?.trim() || null,
      date_of_birth: payload.date_of_birth || null,
      address: payload.address?.trim() || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )

  if (error) {
    throw new Error(error.message)
  }
}

export async function uploadMemberAvatar(
  targetUserId: string,
  file: File,
  previousPath?: string | null,
  _actorAdminId?: string,
): Promise<{ path: string; signedUrl: string | null }> {
  void _actorAdminId
  const validationError = validateImageFile(file, 2 * 1024 * 1024)
  if (validationError) {
    throw new Error(validationError)
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const safeExt = ext.replace(/[^a-z0-9]/g, '') || 'png'
  const filePath = `${targetUserId}/avatar-${Date.now()}.${safeExt}`

  const { error: uploadError } = await supabase.storage
    .from('member_avatars')
    .upload(filePath, file, { upsert: true, contentType: file.type })

  if (uploadError) {
    throw new Error(uploadError.message)
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update({
      avatar_url: filePath,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetUserId)

  if (updateError) {
    throw new Error(updateError.message)
  }

  if (previousPath && !previousPath.startsWith('http')) {
    await supabase.storage.from('member_avatars').remove([previousPath])
  }

  const { data } = await supabase.storage
    .from('member_avatars')
    .createSignedUrl(filePath, 3600)

  return { path: filePath, signedUrl: data?.signedUrl ?? null }
}

export async function removeMemberAvatar(
  targetUserId: string,
  previousPath?: string | null,
  _actorAdminId?: string,
): Promise<void> {
  void _actorAdminId
  if (previousPath && !previousPath.startsWith('http')) {
    await supabase.storage.from('member_avatars').remove([previousPath])
  }

  const { error } = await supabase
    .from('profiles')
    .update({
      avatar_url: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', targetUserId)

  if (error) {
    throw new Error(error.message)
  }
}

export async function fetchLoginAppearance(): Promise<LoginAppearanceSetting> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value, updated_at')
    .eq('key', 'login_appearance')
    .maybeSingle()

  if (error || !data?.value || typeof data.value !== 'object') {
    return { display_image_url: null, display_image_path: null, updated_at: null }
  }

  const val = data.value as Record<string, unknown>
  return {
    display_image_url: typeof val.display_image_url === 'string' ? val.display_image_url : null,
    display_image_path: typeof val.display_image_path === 'string' ? val.display_image_path : null,
    updated_at: data.updated_at ?? null,
  }
}

export async function uploadLoginAppearanceImage(
  adminUserId: string,
  file: File,
  previousPath?: string | null,
): Promise<LoginAppearanceSetting> {
  const validationError = validateImageFile(file, 5 * 1024 * 1024)
  if (validationError) {
    throw new Error(validationError)
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const safeExt = ext.replace(/[^a-z0-9]/g, '') || 'png'
  const filePath = `login/banner-${Date.now()}.${safeExt}`

  const { error: uploadError } = await supabase.storage
    .from('public_assets')
    .upload(filePath, file, { upsert: true, contentType: file.type })

  if (uploadError) {
    throw new Error(uploadError.message)
  }

  const { data: urlData } = supabase.storage.from('public_assets').getPublicUrl(filePath)
  const nextValue: LoginAppearanceSetting = {
    display_image_url: urlData.publicUrl,
    display_image_path: filePath,
    updated_at: new Date().toISOString(),
  }

  const { error: upsertError } = await supabase.from('app_settings').upsert(
    {
      key: 'login_appearance',
      value: nextValue,
      updated_by: adminUserId,
      updated_at: nextValue.updated_at,
    },
    { onConflict: 'key' },
  )

  if (upsertError) {
    throw new Error(upsertError.message)
  }

  if (previousPath) {
    await supabase.storage.from('public_assets').remove([previousPath])
  }

  return nextValue
}

export async function removeLoginAppearanceImage(
  adminUserId: string,
  previousPath?: string | null,
): Promise<LoginAppearanceSetting> {
  if (previousPath) {
    await supabase.storage.from('public_assets').remove([previousPath])
  }

  const emptyValue: LoginAppearanceSetting = {
    display_image_url: null,
    display_image_path: null,
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase.from('app_settings').upsert(
    {
      key: 'login_appearance',
      value: emptyValue,
      updated_by: adminUserId,
      updated_at: emptyValue.updated_at,
    },
    { onConflict: 'key' },
  )

  if (error) {
    throw new Error(error.message)
  }

  return emptyValue
}

export async function fetchWhatsAppCancellationSetting(): Promise<WhatsAppCancellationSetting> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value, updated_at')
    .eq('key', 'whatsapp_meeting_cancellation_enabled')
    .maybeSingle()

  if (error || !data?.value || typeof data.value !== 'object') {
    return { enabled: false, updated_at: null }
  }

  const val = data.value as Record<string, unknown>
  return {
    enabled: val.enabled === true,
    updated_at: data.updated_at ?? null,
  }
}

export async function updateWhatsAppCancellationSetting(
  adminUserId: string,
  enabled: boolean,
): Promise<WhatsAppCancellationSetting> {
  const updatedAt = new Date().toISOString()
  const nextValue: WhatsAppCancellationSetting = {
    enabled,
    updated_at: updatedAt,
  }

  const { error } = await supabase.from('app_settings').upsert(
    {
      key: 'whatsapp_meeting_cancellation_enabled',
      value: nextValue,
      updated_by: adminUserId,
      updated_at: updatedAt,
    },
    { onConflict: 'key' },
  )

  if (error) {
    throw new Error(error.message)
  }

  return nextValue
}

export async function fetchWebsiteBranding(): Promise<WebsiteBrandingSetting> {
  const { data, error } = await supabase
    .from('app_settings')
    .select('value, updated_at')
    .eq('key', 'website_branding')
    .maybeSingle()

  if (error || !data?.value || typeof data.value !== 'object') {
    return { logo_url: null, logo_path: null, logo_size: 40, updated_at: null }
  }

  const val = data.value as Record<string, unknown>
  const parsedSize = typeof val.logo_size === 'number' ? val.logo_size : 40
  return {
    logo_url: typeof val.logo_url === 'string' ? val.logo_url : null,
    logo_path: typeof val.logo_path === 'string' ? val.logo_path : null,
    logo_size: Math.min(80, Math.max(24, parsedSize)),
    updated_at: data.updated_at ?? null,
  }
}

export async function saveWebsiteBrandingLogo(
  adminUserId: string,
  file: File,
  logoSize: number,
  previousPath?: string | null,
): Promise<WebsiteBrandingSetting> {
  const validationError = validateImageFile(file, 5 * 1024 * 1024)
  if (validationError) {
    throw new Error(validationError)
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const safeExt = ext.replace(/[^a-z0-9]/g, '') || 'png'
  const filePath = `branding/logo-${Date.now()}.${safeExt}`

  const { error: uploadError } = await supabase.storage
    .from('public_assets')
    .upload(filePath, file, { upsert: true, contentType: file.type })

  if (uploadError) {
    throw new Error(uploadError.message)
  }

  const { data: urlData } = supabase.storage.from('public_assets').getPublicUrl(filePath)
  const clampedSize = Math.min(80, Math.max(24, Math.round(logoSize)))
  const nextValue: WebsiteBrandingSetting = {
    logo_url: urlData.publicUrl,
    logo_path: filePath,
    logo_size: clampedSize,
    updated_at: new Date().toISOString(),
  }

  const { error: upsertError } = await supabase.from('app_settings').upsert(
    {
      key: 'website_branding',
      value: nextValue,
      updated_by: adminUserId,
      updated_at: nextValue.updated_at,
    },
    { onConflict: 'key' },
  )

  if (upsertError) {
    throw new Error(upsertError.message)
  }

  if (previousPath) {
    await supabase.storage.from('public_assets').remove([previousPath])
  }

  return nextValue
}

export async function updateWebsiteBrandingSize(
  adminUserId: string,
  logoSize: number,
  current: WebsiteBrandingSetting,
): Promise<WebsiteBrandingSetting> {
  const clampedSize = Math.min(80, Math.max(24, Math.round(logoSize)))
  const nextValue: WebsiteBrandingSetting = {
    ...current,
    logo_size: clampedSize,
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase.from('app_settings').upsert(
    {
      key: 'website_branding',
      value: nextValue,
      updated_by: adminUserId,
      updated_at: nextValue.updated_at,
    },
    { onConflict: 'key' },
  )

  if (error) {
    throw new Error(error.message)
  }

  return nextValue
}

export async function removeWebsiteBrandingLogo(
  adminUserId: string,
  logoSize: number,
  previousPath?: string | null,
): Promise<WebsiteBrandingSetting> {
  if (previousPath) {
    await supabase.storage.from('public_assets').remove([previousPath])
  }

  const nextValue: WebsiteBrandingSetting = {
    logo_url: null,
    logo_path: null,
    logo_size: Math.min(80, Math.max(24, Math.round(logoSize))),
    updated_at: new Date().toISOString(),
  }

  const { error } = await supabase.from('app_settings').upsert(
    {
      key: 'website_branding',
      value: nextValue,
      updated_by: adminUserId,
      updated_at: nextValue.updated_at,
    },
    { onConflict: 'key' },
  )

  if (error) {
    throw new Error(error.message)
  }

  return nextValue
}

export async function fetchPublicAvailableTeams(): Promise<PublicTeamOption[]> {
  const { data, error } = await supabase.rpc('get_public_available_teams')
  if (error) {
    throw new Error(error.message)
  }
  return (data ?? []) as PublicTeamOption[]
}

export async function fetchWorkspaceCapacity(): Promise<WorkspaceCapacityInfo> {
  const { data, error } = await supabase.rpc('get_workspace_capacity')
  if (error || !data) {
    const { count } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('approval_status', 'approved')
    const approved = count ?? 0
    return {
      approved_members: approved,
      pending_members: 0,
      max_workspace_capacity: 20,
      available_workspace_spaces: Math.max(0, 20 - approved),
      is_workspace_full: approved >= 20,
      total_teams: 0,
      teams_under_target: 0,
      target_min_team_capacity: 4,
      max_team_capacity: 5,
    }
  }
  return data as WorkspaceCapacityInfo
}

export async function memberJoinTeam(
  teamId: string,
): Promise<{ team_id: string; team_name: string }> {
  const { data, error } = await supabase.rpc('member_join_team', {
    p_team_id: teamId,
  })
  if (error) {
    throw new Error(error.message)
  }
  return data as { team_id: string; team_name: string }
}

export async function adminAssignTeamMembers(
  teamId: string,
  memberIds: string[],
): Promise<void> {
  const uniqueIds = Array.from(new Set(memberIds.filter(Boolean)))
  if (uniqueIds.length > 20) {
    throw new Error('A team can have a maximum of 20 members (including the team leader).')
  }
  const { error } = await supabase.rpc('admin_assign_team_members', {
    p_team_id: teamId,
    p_member_ids: uniqueIds,
  })
  if (error) {
    throw new Error(error.message)
  }
}

export async function uploadTeamPhoto(
  file: File,
  previousPath?: string | null,
): Promise<{ url: string; path: string }> {
  const validationError = validateImageFile(file, 5 * 1024 * 1024)
  if (validationError) {
    throw new Error(validationError)
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || 'png'
  const safeExt = ext.replace(/[^a-z0-9]/g, '') || 'png'
  const filePath = `teams/team-${Date.now()}.${safeExt}`

  const { error: uploadError } = await supabase.storage
    .from('public_assets')
    .upload(filePath, file, { upsert: true, contentType: file.type })

  if (uploadError) {
    throw new Error(uploadError.message)
  }

  const { data: urlData } = supabase.storage.from('public_assets').getPublicUrl(filePath)

  if (previousPath) {
    await supabase.storage.from('public_assets').remove([previousPath])
  }

  return { url: urlData.publicUrl, path: filePath }
}

export async function removeTeamPhotoAsset(previousPath?: string | null): Promise<void> {
  if (previousPath) {
    await supabase.storage.from('public_assets').remove([previousPath])
  }
}

export async function fetchTeams(options?: {
  includeInactive?: boolean
}): Promise<TeamSummary[]> {
  let teamsQuery = supabase.from('teams').select('*').order('name', { ascending: true })
  if (!options?.includeInactive) {
    teamsQuery = teamsQuery.eq('is_active', true)
  }

  const [teamsRes, profilesRes, teamMembersRes, projectsRes] = await Promise.all([
    teamsQuery,
    supabase.from('profiles').select('*'),
    supabase.from('team_members').select('team_id, user_id'),
    supabase.from('projects').select('id, team_id, status'),
  ])

  if (teamsRes.error) {
    throw new Error(teamsRes.error.message)
  }

  const profiles = (profilesRes.data ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))

  const profileMap = new Map<string, Profile & { resolved_avatar_url?: string | null }>()
  for (const p of profiles) {
    profileMap.set(p.id, {
      ...p,
      resolved_avatar_url: p.avatar_url ? (avatarMap.get(p.avatar_url) ?? null) : null,
    })
  }

  const membersByTeam = new Map<string, Set<string>>()
  for (const tm of teamMembersRes.data ?? []) {
    const set = membersByTeam.get(tm.team_id) ?? new Set<string>()
    set.add(tm.user_id)
    membersByTeam.set(tm.team_id, set)
  }

  const completedByTeam = new Map<string, number>()
  const ongoingByTeam = new Map<string, number>()
  for (const project of projectsRes.data ?? []) {
    if (!project.team_id) continue
    if (project.status === 'completed') {
      completedByTeam.set(project.team_id, (completedByTeam.get(project.team_id) ?? 0) + 1)
    } else if (project.status === 'ongoing') {
      ongoingByTeam.set(project.team_id, (ongoingByTeam.get(project.team_id) ?? 0) + 1)
    }
  }

  return ((teamsRes.data ?? []) as Team[]).map((team) => {
    const memberSet = membersByTeam.get(team.id) ?? new Set<string>()
    const maxMembers = typeof team.max_members === 'number' ? team.max_members : 20
    const memberCount = memberSet.size
    const membersPreview = Array.from(memberSet)
      .map((uid) => profileMap.get(uid))
      .filter((p): p is Profile & { resolved_avatar_url?: string | null } => Boolean(p))
      .slice(0, 5)
      .map((p) => ({
        id: p.id,
        name: p.full_name || p.display_name || p.member_id,
        resolved_avatar_url: p.resolved_avatar_url ?? null,
      }))
    return {
      ...team,
      max_members: maxMembers,
      leader: team.leader_id ? (profileMap.get(team.leader_id) ?? null) : null,
      membersPreview,
      memberCount,
      availableSpaces: Math.max(0, maxMembers - memberCount),
      isFull: memberCount >= maxMembers,
      completedProjectCount: completedByTeam.get(team.id) ?? 0,
      ongoingProjectCount: ongoingByTeam.get(team.id) ?? 0,
    }
  })
}

export interface TeamDetailData {
  team: Team
  leader: (Profile & { resolved_avatar_url?: string | null }) | null
  members: Array<{
    profile: Profile & { resolved_avatar_url?: string | null }
    roles: Array<{ id: string; name: string }>
    isLeader: boolean
  }>
  projects: Project[]
}

export async function fetchTeamDetail(teamId: string): Promise<TeamDetailData | null> {
  const { data: team, error: teamError } = await supabase
    .from('teams')
    .select('*')
    .eq('id', teamId)
    .maybeSingle()

  if (teamError) {
    throw new Error(teamError.message)
  }
  if (!team) {
    return null
  }

  const [teamMembersRes, projectsRes, rolesRes, memberRolesRes] = await Promise.all([
    supabase.from('team_members').select('user_id').eq('team_id', teamId),
    supabase.from('projects').select('*').eq('team_id', teamId).order('created_at', { ascending: false }),
    supabase.from('roles').select('id, name'),
    supabase.from('member_roles').select('user_id, role_id'),
  ])

  const memberIds = new Set<string>((teamMembersRes.data ?? []).map((tm) => tm.user_id))
  if (team.leader_id) {
    memberIds.add(team.leader_id)
  }

  const userIdsArray = Array.from(memberIds)
  const { data: profilesData, error: profilesError } =
    userIdsArray.length > 0
      ? await supabase.from('profiles').select('*').in('id', userIdsArray).order('full_name', { ascending: true })
      : { data: [] as Profile[], error: null }

  if (profilesError) {
    throw new Error(profilesError.message)
  }

  const profiles = (profilesData ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))

  const roleMap = new Map<string, { id: string; name: string }>()
  for (const r of rolesRes.data ?? []) {
    roleMap.set(r.id, { id: r.id, name: r.name })
  }

  const userRolesMap = new Map<string, Array<{ id: string; name: string }>>()
  for (const mr of memberRolesRes.data ?? []) {
    const role = roleMap.get(mr.role_id)
    if (!role) continue
    const list = userRolesMap.get(mr.user_id) ?? []
    list.push(role)
    userRolesMap.set(mr.user_id, list)
  }

  const enrichedProfiles = profiles.map((p) => ({
    ...p,
    resolved_avatar_url: p.avatar_url ? (avatarMap.get(p.avatar_url) ?? null) : null,
  }))
  const leader = team.leader_id ? (enrichedProfiles.find((p) => p.id === team.leader_id) ?? null) : null

  return {
    team: team as Team,
    leader,
    members: enrichedProfiles.map((profile) => ({
      profile,
      roles: userRolesMap.get(profile.id) ?? [],
      isLeader: team.leader_id === profile.id,
    })),
    projects: (projectsRes.data ?? []) as Project[],
  }
}

export async function createTeam(
  _adminUserId: string,
  payload: {
    name: string
    description: string
    leader_id: string | null
    leader_responsibilities: string
    member_ids: string[]
    photo_url?: string | null
    photo_path?: string | null
  },
): Promise<Team> {
  const memberIds = Array.from(new Set(payload.member_ids.filter(Boolean)))
  if (payload.leader_id && !memberIds.includes(payload.leader_id)) {
    throw new Error('Selected team leader must be an assigned member of this team.')
  }
  if (memberIds.length > 20) {
    throw new Error('A team can have a maximum of 20 members (including the team leader).')
  }

  const { data, error } = await supabase.rpc('admin_save_team', {
    p_team_id: null,
    p_name: payload.name.trim(),
    p_description: payload.description.trim(),
    p_leader_id: payload.leader_id || null,
    p_leader_responsibilities: payload.leader_responsibilities.trim(),
    p_member_ids: memberIds,
    p_photo_url: payload.photo_url ?? null,
    p_photo_path: payload.photo_path ?? null,
  })

  if (error) {
    throw new Error(error.message)
  }

  return data as Team
}

export async function updateTeam(
  _adminUserId: string,
  teamId: string,
  payload: {
    name: string
    description: string
    leader_id: string | null
    leader_responsibilities: string
    member_ids: string[]
    photo_url?: string | null
    photo_path?: string | null
  },
): Promise<void> {
  const memberIds = Array.from(new Set(payload.member_ids.filter(Boolean)))
  if (payload.leader_id && !memberIds.includes(payload.leader_id)) {
    throw new Error('Selected team leader must be an assigned member of this team.')
  }
  if (memberIds.length > 20) {
    throw new Error('A team can have a maximum of 20 members (including the team leader).')
  }

  const { error } = await supabase.rpc('admin_save_team', {
    p_team_id: teamId,
    p_name: payload.name.trim(),
    p_description: payload.description.trim(),
    p_leader_id: payload.leader_id || null,
    p_leader_responsibilities: payload.leader_responsibilities.trim(),
    p_member_ids: memberIds,
    p_photo_url: payload.photo_url ?? null,
    p_photo_path: payload.photo_path ?? null,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function updateTeamLeader(
  _adminUserId: string,
  teamId: string,
  teamName: string,
  leaderId: string | null,
  leaderResponsibilities: string,
): Promise<void> {
  if (leaderId) {
    const { data: membership } = await supabase
      .from('team_members')
      .select('user_id')
      .eq('team_id', teamId)
      .eq('user_id', leaderId)
      .maybeSingle()
    if (!membership) {
      throw new Error(
        `Selected leader must already be an assigned member of "${teamName}". Assign them to the team first (max 20 members).`,
      )
    }
  }

  const { error } = await supabase
    .from('teams')
    .update({
      leader_id: leaderId || null,
      leader_responsibilities: leaderResponsibilities.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', teamId)

  if (error) {
    throw new Error(error.message)
  }
}

export async function setTeamActiveStatus(
  _adminUserId: string,
  teamId: string,
  _teamName: string,
  isActive: boolean,
): Promise<void> {
  const { error } = await supabase
    .from('teams')
    .update({
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq('id', teamId)

  if (error) {
    throw new Error(error.message)
  }
}

export async function deleteTeam(_adminUserId: string, teamId: string, _teamName: string): Promise<void> {
  void _teamName
  const { data: teamRow } = await supabase
    .from('teams')
    .select('photo_path')
    .eq('id', teamId)
    .maybeSingle()

  // Detach projects safely before deleting team
  const { error: detachError } = await supabase
    .from('projects')
    .update({ team_id: null, updated_at: new Date().toISOString() })
    .eq('team_id', teamId)

  if (detachError) {
    throw new Error(detachError.message)
  }

  const { error: clearLeaderErr } = await supabase
    .from('teams')
    .update({ leader_id: null })
    .eq('id', teamId)
  if (clearLeaderErr) {
    throw new Error(clearLeaderErr.message)
  }

  const { error: clearMembersErr } = await supabase
    .from('team_members')
    .delete()
    .eq('team_id', teamId)
  if (clearMembersErr) {
    throw new Error(clearMembersErr.message)
  }

  const { error } = await supabase.from('teams').delete().eq('id', teamId)
  if (error) {
    throw new Error(error.message)
  }

  if (teamRow?.photo_path) {
    await supabase.storage.from('public_assets').remove([teamRow.photo_path])
  }
}

export async function fetchProjects(): Promise<ProjectSummary[]> {
  const [projectsRes, teamsRes, profilesRes, projectMembersRes] = await Promise.all([
    supabase.from('projects').select('*').order('created_at', { ascending: false }),
    supabase.from('teams').select('id, name'),
    supabase.from('profiles').select('*'),
    supabase.from('project_members').select('project_id, user_id'),
  ])

  if (projectsRes.error) {
    throw new Error(projectsRes.error.message)
  }

  const profiles = (profilesRes.data ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))

  const teamMap = new Map<string, { id: string; name: string }>()
  for (const t of teamsRes.data ?? []) {
    teamMap.set(t.id, { id: t.id, name: t.name })
  }

  const profileMap = new Map<string, Profile & { resolved_avatar_url?: string | null }>()
  for (const p of profiles) {
    profileMap.set(p.id, {
      ...p,
      resolved_avatar_url: p.avatar_url ? (avatarMap.get(p.avatar_url) ?? null) : null,
    })
  }

  const memberCountMap = new Map<string, number>()
  for (const pm of projectMembersRes.data ?? []) {
    memberCountMap.set(pm.project_id, (memberCountMap.get(pm.project_id) ?? 0) + 1)
  }

  return ((projectsRes.data ?? []) as Project[]).map((project) => ({
    ...project,
    team: project.team_id ? (teamMap.get(project.team_id) ?? null) : null,
    leader: project.leader_id ? (profileMap.get(project.leader_id) ?? null) : null,
    memberCount: memberCountMap.get(project.id) ?? 0,
  }))
}

export interface ProjectDetailData {
  project: Project
  team: Team | null
  leader: (Profile & { resolved_avatar_url?: string | null }) | null
  members: Array<{
    profile: Profile & { resolved_avatar_url?: string | null }
    roles: Array<{ id: string; name: string }>
    isLeader: boolean
  }>
}

export async function fetchProjectDetail(projectId: string): Promise<ProjectDetailData | null> {
  const { data: project, error: projectError } = await supabase
    .from('projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle()

  if (projectError) {
    throw new Error(projectError.message)
  }
  if (!project) {
    return null
  }

  const [teamRes, projectMembersRes, teamMembersRes, rolesRes, memberRolesRes] = await Promise.all([
    project.team_id
      ? supabase.from('teams').select('*').eq('id', project.team_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    supabase.from('project_members').select('user_id').eq('project_id', projectId),
    project.team_id
      ? supabase.from('team_members').select('user_id').eq('team_id', project.team_id)
      : Promise.resolve({ data: [] as Array<{ user_id: string }>, error: null }),
    supabase.from('roles').select('id, name'),
    supabase.from('member_roles').select('user_id, role_id'),
  ])

  const memberIds = new Set<string>((projectMembersRes.data ?? []).map((pm) => pm.user_id))
  for (const tm of teamMembersRes.data ?? []) {
    memberIds.add(tm.user_id)
  }
  if (project.leader_id) {
    memberIds.add(project.leader_id)
  }

  const userIdsArray = Array.from(memberIds)
  const { data: profilesData, error: profilesError } =
    userIdsArray.length > 0
      ? await supabase.from('profiles').select('*').in('id', userIdsArray).order('full_name', { ascending: true })
      : { data: [] as Profile[], error: null }

  if (profilesError) {
    throw new Error(profilesError.message)
  }

  const profiles = (profilesData ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))

  const roleMap = new Map<string, { id: string; name: string }>()
  for (const r of rolesRes.data ?? []) {
    roleMap.set(r.id, { id: r.id, name: r.name })
  }

  const userRolesMap = new Map<string, Array<{ id: string; name: string }>>()
  for (const mr of memberRolesRes.data ?? []) {
    const role = roleMap.get(mr.role_id)
    if (!role) continue
    const list = userRolesMap.get(mr.user_id) ?? []
    list.push(role)
    userRolesMap.set(mr.user_id, list)
  }

  const enrichedProfiles = profiles.map((p) => ({
    ...p,
    resolved_avatar_url: p.avatar_url ? (avatarMap.get(p.avatar_url) ?? null) : null,
  }))
  const leader = project.leader_id
    ? (enrichedProfiles.find((p) => p.id === project.leader_id) ?? null)
    : null

  return {
    project: project as Project,
    team: (teamRes.data ?? null) as Team | null,
    leader,
    members: enrichedProfiles.map((profile) => ({
      profile,
      roles: userRolesMap.get(profile.id) ?? [],
      isLeader: project.leader_id === profile.id,
    })),
  }
}

export async function createProject(
  adminUserId: string,
  payload: {
    name: string
    description: string
    team_id: string | null
    leader_id: string | null
    status: ProjectStatus
    progress: number
    start_date: string | null
    expected_completion_date: string | null
    actual_completion_date: string | null
    outcome: string
    member_ids: string[]
  },
): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .insert({
      name: payload.name.trim(),
      description: payload.description.trim(),
      team_id: payload.team_id || null,
      leader_id: payload.leader_id || null,
      status: payload.status,
      progress: payload.status === 'completed' ? 100 : payload.progress,
      start_date: payload.start_date || null,
      expected_completion_date: payload.expected_completion_date || null,
      actual_completion_date: payload.actual_completion_date || null,
      completion_date: payload.actual_completion_date || payload.expected_completion_date || null,
      outcome: payload.outcome.trim(),
    })
    .select()
    .single()

  if (error) {
    throw new Error(error.message)
  }

  const project = data as Project
  const memberIds = new Set(payload.member_ids)
  if (payload.leader_id) {
    memberIds.add(payload.leader_id)
  }

  if (memberIds.size > 0) {
    const { error: memberError } = await supabase.from('project_members').insert(
      Array.from(memberIds).map((userId) => ({
        project_id: project.id,
        user_id: userId,
      })),
    )
    if (memberError) {
      throw new Error(memberError.message)
    }
  }

  return project
}

export async function updateProject(
  _adminUserId: string,
  projectId: string,
  payload: {
    name: string
    description: string
    team_id: string | null
    leader_id: string | null
    status: ProjectStatus
    progress: number
    start_date: string | null
    expected_completion_date: string | null
    actual_completion_date: string | null
    outcome: string
    member_ids?: string[]
  },
): Promise<void> {
  const { error } = await supabase
    .from('projects')
    .update({
      name: payload.name.trim(),
      description: payload.description.trim(),
      team_id: payload.team_id || null,
      leader_id: payload.leader_id || null,
      status: payload.status,
      progress: payload.status === 'completed' ? 100 : payload.progress,
      start_date: payload.start_date || null,
      expected_completion_date: payload.expected_completion_date || null,
      actual_completion_date: payload.actual_completion_date || null,
      completion_date: payload.actual_completion_date || payload.expected_completion_date || null,
      outcome: payload.outcome.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', projectId)

  if (error) {
    throw new Error(error.message)
  }

  if (payload.member_ids !== undefined) {
    const desired = new Set(payload.member_ids)
    if (payload.leader_id) {
      desired.add(payload.leader_id)
    }

    const { error: delError } = await supabase
      .from('project_members')
      .delete()
      .eq('project_id', projectId)

    if (delError) {
      throw new Error(delError.message)
    }

    if (desired.size > 0) {
      const { error: insError } = await supabase.from('project_members').insert(
        Array.from(desired).map((userId) => ({
          project_id: projectId,
          user_id: userId,
        })),
      )
      if (insError) {
        throw new Error(insError.message)
      }
    }
  }
}

export async function deleteProject(
  _adminUserId: string,
  projectId: string,
  _projectName: string,
): Promise<void> {
  void _projectName
  const { error: clearMembersErr } = await supabase
    .from('project_members')
    .delete()
    .eq('project_id', projectId)

  if (clearMembersErr) {
    throw new Error(clearMembersErr.message)
  }

  const { error } = await supabase.from('projects').delete().eq('id', projectId)
  if (error) {
    throw new Error(error.message)
  }
}

export async function fetchRoles(): Promise<RoleSummary[]> {
  const [rolesRes, memberRolesRes] = await Promise.all([
    supabase.from('roles').select('*').order('name', { ascending: true }),
    supabase.from('member_roles').select('role_id, user_id'),
  ])

  if (rolesRes.error) {
    throw new Error(rolesRes.error.message)
  }

  const countMap = new Map<string, number>()
  for (const mr of memberRolesRes.data ?? []) {
    countMap.set(mr.role_id, (countMap.get(mr.role_id) ?? 0) + 1)
  }

  return ((rolesRes.data ?? []) as OrganizationalRole[]).map((role) => ({
    ...role,
    memberCount: countMap.get(role.id) ?? 0,
  }))
}

export interface RoleDetailData {
  role: OrganizationalRole
  members: Array<{
    profile: Profile & { resolved_avatar_url?: string | null }
    teams: Array<{ id: string; name: string }>
  }>
}

export async function fetchRoleDetail(roleId: string): Promise<RoleDetailData | null> {
  const { data: role, error: roleError } = await supabase
    .from('roles')
    .select('*')
    .eq('id', roleId)
    .maybeSingle()

  if (roleError) {
    throw new Error(roleError.message)
  }
  if (!role) {
    return null
  }

  const { data: assignments, error: assignError } = await supabase
    .from('member_roles')
    .select('user_id')
    .eq('role_id', roleId)

  if (assignError) {
    throw new Error(assignError.message)
  }

  const userIds = (assignments ?? []).map((a) => a.user_id)
  if (userIds.length === 0) {
    return { role: role as OrganizationalRole, members: [] }
  }

  const [profilesRes, teamMembersRes, teamsRes] = await Promise.all([
    supabase.from('profiles').select('*').in('id', userIds).order('full_name', { ascending: true }),
    supabase.from('team_members').select('team_id, user_id').in('user_id', userIds),
    supabase.from('teams').select('id, name'),
  ])

  if (profilesRes.error) {
    throw new Error(profilesRes.error.message)
  }

  const profiles = (profilesRes.data ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))

  const teamMap = new Map<string, { id: string; name: string }>()
  for (const t of teamsRes.data ?? []) {
    teamMap.set(t.id, { id: t.id, name: t.name })
  }

  const userTeamsMap = new Map<string, Array<{ id: string; name: string }>>()
  for (const tm of teamMembersRes.data ?? []) {
    const team = teamMap.get(tm.team_id)
    if (!team) continue
    const list = userTeamsMap.get(tm.user_id) ?? []
    list.push(team)
    userTeamsMap.set(tm.user_id, list)
  }

  return {
    role: role as OrganizationalRole,
    members: profiles.map((profile) => ({
      profile: {
        ...profile,
        resolved_avatar_url: profile.avatar_url ? (avatarMap.get(profile.avatar_url) ?? null) : null,
      },
      teams: userTeamsMap.get(profile.id) ?? [],
    })),
  }
}

export async function createOrganizationalRole(
  adminUserId: string,
  payload: { name: string; description: string; responsibilities: string },
): Promise<OrganizationalRole> {
  const { data, error } = await supabase
    .from('roles')
    .insert({
      name: payload.name.trim(),
      description: payload.description.trim(),
      responsibilities: payload.responsibilities.trim(),
    })
    .select()
    .single()

  if (error) {
    throw new Error(error.message)
  }

  const role = data as OrganizationalRole
  return role
}

export async function updateOrganizationalRole(
  _adminUserId: string,
  roleId: string,
  payload: { name: string; description: string; responsibilities: string },
): Promise<void> {
  const { error } = await supabase
    .from('roles')
    .update({
      name: payload.name.trim(),
      description: payload.description.trim(),
      responsibilities: payload.responsibilities.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', roleId)

  if (error) {
    throw new Error(error.message)
  }
}

export async function deleteOrganizationalRole(
  _adminUserId: string,
  roleId: string,
  roleName: string,
): Promise<void> {
  const { count, error: countErr } = await supabase
    .from('member_roles')
    .select('*', { count: 'exact', head: true })
    .eq('role_id', roleId)

  if (countErr) {
    throw new Error(countErr.message)
  }
  if ((count ?? 0) > 0) {
    throw new Error(
      `Role "${roleName}" is currently assigned to ${count} member(s). Unassign members first before deleting this role.`,
    )
  }

  const { error } = await supabase.from('roles').delete().eq('id', roleId)
  if (error) {
    throw new Error(error.message)
  }
}

export async function setMemberOrganizationalRoles(
  _adminUserId: string,
  targetUserId: string,
  roleIds: string[],
  _memberName: string,
): Promise<void> {
  void _memberName
  const desiredIds = Array.from(new Set(roleIds))
  const { data: existingRows, error: fetchError } = await supabase
    .from('member_roles')
    .select('role_id')
    .eq('user_id', targetUserId)

  if (fetchError) {
    throw new Error(fetchError.message)
  }

  const currentIds = new Set((existingRows ?? []).map((row) => row.role_id))
  const toRemove = Array.from(currentIds).filter((id) => !desiredIds.includes(id))
  const toAdd = desiredIds.filter((id) => !currentIds.has(id))

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from('member_roles')
      .delete()
      .eq('user_id', targetUserId)
      .in('role_id', toRemove)
    if (deleteError) {
      throw new Error(deleteError.message)
    }
  }

  if (toAdd.length > 0) {
    const { error: insertError } = await supabase.from('member_roles').insert(
      toAdd.map((roleId) => ({
        user_id: targetUserId,
        role_id: roleId,
      })),
    )
    if (insertError) {
      throw new Error(insertError.message)
    }
  }
}

export async function setRoleAssignedMembers(
  _adminUserId: string,
  roleId: string,
  _roleName: string,
  userIds: string[],
): Promise<void> {
  const desiredIds = Array.from(new Set(userIds))
  const { data: existingRows, error: fetchError } = await supabase
    .from('member_roles')
    .select('user_id')
    .eq('role_id', roleId)

  if (fetchError) {
    throw new Error(fetchError.message)
  }

  const currentIds = new Set((existingRows ?? []).map((row) => row.user_id))
  const toRemove = Array.from(currentIds).filter((id) => !desiredIds.includes(id))
  const toAdd = desiredIds.filter((id) => !currentIds.has(id))

  if (toRemove.length > 0) {
    const { error: deleteError } = await supabase
      .from('member_roles')
      .delete()
      .eq('role_id', roleId)
      .in('user_id', toRemove)
    if (deleteError) {
      throw new Error(deleteError.message)
    }
  }

  if (toAdd.length > 0) {
    const { error: insertError } = await supabase.from('member_roles').insert(
      toAdd.map((userId) => ({
        user_id: userId,
        role_id: roleId,
      })),
    )
    if (insertError) {
      throw new Error(insertError.message)
    }
  }
}

export async function fetchGroupMessages(options?: {
  limit?: number
  beforeTimestamp?: string
}): Promise<{ messages: GroupMessageWithSender[]; hasMore: boolean }> {
  const limit = options?.limit ?? 30

  let query = supabase
    .from('group_messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit + 1)

  if (options?.beforeTimestamp) {
    query = query.lt('created_at', options.beforeTimestamp)
  }

  const { data, error } = await query
  if (error) {
    throw new Error(error.message)
  }

  const rawRows = (data ?? []) as GroupMessage[]
  const hasMore = rawRows.length > limit
  const pageRows = (hasMore ? rawRows.slice(0, limit) : rawRows).reverse()

  const senderIds = Array.from(new Set(pageRows.map((m) => m.sender_id)))
  const senderMap = new Map<string, Profile>()
  const avatarMap = new Map<string, string>()

  if (senderIds.length > 0) {
    const { data: senders } = await supabase
      .from('profiles')
      .select('id, member_id, full_name, display_name, avatar_url')
      .in('id', senderIds)

    for (const s of (senders ?? []) as Profile[]) {
      senderMap.set(s.id, s)
    }
    const resolved = await resolveAvatarMap(
      ((senders ?? []) as Profile[]).map((s) => s.avatar_url),
    )
    resolved.forEach((v, k) => avatarMap.set(k, v))
  }

  const messages: GroupMessageWithSender[] = pageRows.map((row) => {
    const sender = senderMap.get(row.sender_id)
    const senderName =
      sender?.full_name?.trim() ||
      sender?.display_name?.trim() ||
      sender?.member_id ||
      'Team Member'
    return {
      ...row,
      sender_name: senderName,
      sender_member_id: sender?.member_id ?? '',
      sender_avatar_url: sender?.avatar_url ? (avatarMap.get(sender.avatar_url) ?? null) : null,
    }
  })

  return { messages, hasMore }
}

export async function sendGroupMessage(content: string): Promise<void> {
  const trimmed = content.trim()
  if (trimmed.length === 0) {
    throw new Error('Message cannot be empty.')
  }
  if (trimmed.length > 1000) {
    throw new Error('Message must be 1000 characters or fewer.')
  }

  const { error } = await supabase.from('group_messages').insert({
    content: trimmed,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function deleteGroupMessage(
  _userId: string,
  messageId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from('group_messages')
    .delete()
    .eq('id', messageId)
    .select('id')
  if (error) {
    throw new Error(error.message)
  }
  if (!data || data.length === 0) {
    throw new Error('Message could not be deleted or you do not have permission.')
  }
}

export async function deletePrivateMessage(
  _userId: string,
  messageId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from('private_messages')
    .delete()
    .eq('id', messageId)
    .select('id')
  if (error) {
    throw new Error(error.message)
  }
  if (!data || data.length === 0) {
    throw new Error('Private message could not be deleted or you do not have permission.')
  }
}

export function subscribeToGroupMessages(handlers: {
  onInsert: (message: GroupMessageWithSender) => void
  onDelete: (messageId: string) => void
}): RealtimeChannel {
  return supabase
    .channel('all-members-group-chat')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'group_messages' },
      async (payload) => {
        const row = payload.new as GroupMessage
        const { data: sender } = await supabase
          .from('profiles')
          .select('id, member_id, full_name, display_name, avatar_url')
          .eq('id', row.sender_id)
          .maybeSingle()

        const avatarMap = await resolveAvatarMap([sender?.avatar_url])
        const senderName =
          sender?.full_name?.trim() ||
          sender?.display_name?.trim() ||
          sender?.member_id ||
          'Team Member'

        handlers.onInsert({
          ...row,
          sender_name: senderName,
          sender_member_id: sender?.member_id ?? '',
          sender_avatar_url: sender?.avatar_url
            ? (avatarMap.get(sender.avatar_url) ?? null)
            : null,
        })
      },
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'group_messages' },
      (payload) => {
        const deletedId = (payload.old as { id?: string } | null)?.id
        if (deletedId) {
          handlers.onDelete(deletedId)
        }
      },
    )
    .subscribe()
}

export interface DashboardData {
  stats: {
    totalRegisteredMembers: number
    totalApprovedMembers: number
    pendingApprovals: number
    totalTeams: number
    totalProjects: number
    completedProjects: number
    ongoingProjects: number
    plannedProjects: number
    onHoldProjects: number
    availableRoles: number
  }
  teams: TeamSummary[]
  projects: ProjectSummary[]
  memberDistributionByTeam: Array<{ name: string; count: number }>
  memberDistributionByRole: Array<{ name: string; count: number }>
  recentActivities: Array<ActivityLog & { actorName: string }>
  pendingMembers: Array<Profile & { resolved_avatar_url?: string | null }>
}

export async function fetchDashboardData(isAdmin: boolean): Promise<DashboardData> {
  const [
    profilesRes,
    teams,
    projects,
    rolesRes,
    teamMembersRes,
    memberRolesRes,
    activitiesRes,
  ] = await Promise.all([
    supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    fetchTeams(),
    fetchProjects(),
    supabase.from('roles').select('id, name'),
    supabase.from('team_members').select('team_id, user_id'),
    supabase.from('member_roles').select('role_id, user_id'),
    supabase
      .from('activity_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(10),
  ])

  if (profilesRes.error) {
    throw new Error(profilesRes.error.message)
  }

  const profiles = (profilesRes.data ?? []) as Profile[]
  const avatarMap = await resolveAvatarMap(profiles.map((p) => p.avatar_url))
  const approvedProfiles = profiles.filter((p) => p.approval_status === 'approved')
  const pendingMembers = isAdmin
    ? profiles
        .filter((p) => p.approval_status === 'pending')
        .map((p) => ({
          ...p,
          resolved_avatar_url: p.avatar_url ? (avatarMap.get(p.avatar_url) ?? null) : null,
        }))
    : []

  const profileNameMap = new Map<string, string>()
  for (const p of profiles) {
    profileNameMap.set(p.id, p.full_name || p.display_name || p.member_id)
  }

  const teamCountMap = new Map<string, number>()
  for (const t of teams) {
    teamCountMap.set(t.id, 0)
  }
  for (const tm of teamMembersRes.data ?? []) {
    if (teamCountMap.has(tm.team_id)) {
      teamCountMap.set(tm.team_id, (teamCountMap.get(tm.team_id) ?? 0) + 1)
    }
  }

  const roleList = rolesRes.data ?? []
  const roleCountMap = new Map<string, number>()
  for (const r of roleList) {
    roleCountMap.set(r.id, 0)
  }
  for (const mr of memberRolesRes.data ?? []) {
    if (roleCountMap.has(mr.role_id)) {
      roleCountMap.set(mr.role_id, (roleCountMap.get(mr.role_id) ?? 0) + 1)
    }
  }

  return {
    stats: {
      totalRegisteredMembers: profiles.length,
      totalApprovedMembers: approvedProfiles.length,
      pendingApprovals: pendingMembers.length,
      totalTeams: teams.length,
      totalProjects: projects.length,
      completedProjects: projects.filter((p) => p.status === 'completed').length,
      ongoingProjects: projects.filter((p) => p.status === 'ongoing').length,
      plannedProjects: projects.filter((p) => p.status === 'planned').length,
      onHoldProjects: projects.filter((p) => p.status === 'on_hold').length,
      availableRoles: roleList.length,
    },
    teams,
    projects,
    memberDistributionByTeam: teams.map((t) => ({
      name: t.name,
      count: teamCountMap.get(t.id) ?? 0,
    })),
    memberDistributionByRole: roleList.map((r) => ({
      name: r.name,
      count: roleCountMap.get(r.id) ?? 0,
    })),
    recentActivities: ((activitiesRes.data ?? []) as ActivityLog[]).map((log) => ({
      ...log,
      actorName: log.user_id ? (profileNameMap.get(log.user_id) ?? 'System User') : 'System',
    })),
    pendingMembers,
  }
}

export async function fetchLoginHistory(options?: {
  search?: string
  role?: 'all' | 'admin' | 'member'
  fromDate?: string
  toDate?: string
  page?: number
  pageSize?: number
}): Promise<{
  records: LoginHistoryEntry[]
  totalCount: number
  latestLogin: LoginHistoryEntry | null
}> {
  const page = Math.max(1, options?.page ?? 1)
  const pageSize = Math.max(1, Math.min(100, options?.pageSize ?? 15))
  const fromIdx = (page - 1) * pageSize
  const toIdx = fromIdx + pageSize - 1

  let query = supabase
    .from('login_history')
    .select('*', { count: 'exact' })
    .order('logged_in_at', { ascending: false })

  if (options?.role && options.role !== 'all') {
    query = query.eq('account_role', options.role)
  }

  if (options?.fromDate) {
    query = query.gte('logged_in_at', new Date(`${options.fromDate}T00:00:00`).toISOString())
  }

  if (options?.toDate) {
    query = query.lte('logged_in_at', new Date(`${options.toDate}T23:59:59.999`).toISOString())
  }

  const cleanedSearch = sanitizeSearchTerm(options?.search ?? '')
  if (cleanedSearch) {
    query = query.or(`full_name.ilike.%${cleanedSearch}%,member_id.ilike.%${cleanedSearch}%`)
  }

  const [rowsRes, latestRes] = await Promise.all([
    query.range(fromIdx, toIdx),
    supabase
      .from('login_history')
      .select('*')
      .order('logged_in_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ])

  if (rowsRes.error) {
    throw new Error(rowsRes.error.message)
  }

  const rawRecords = (rowsRes.data ?? []) as LoginHistoryRecord[]
  const latestRaw = (latestRes.data ?? null) as LoginHistoryRecord | null
  const allUserIds = Array.from(
    new Set([
      ...rawRecords.map((r) => r.user_id),
      ...(latestRaw ? [latestRaw.user_id] : []),
    ]),
  )

  const profileMap = new Map<string, Profile>()
  const avatarMap = new Map<string, string>()

  if (allUserIds.length > 0) {
    const { data: profilesData } = await supabase
      .from('profiles')
      .select('id, member_id, full_name, display_name, avatar_url')
      .in('id', allUserIds)

    const profileRows = (profilesData ?? []) as Profile[]
    for (const p of profileRows) {
      profileMap.set(p.id, p)
    }
    const resolved = await resolveAvatarMap(profileRows.map((p) => p.avatar_url))
    resolved.forEach((v, k) => avatarMap.set(k, v))
  }

  const hydrate = (row: LoginHistoryRecord): LoginHistoryEntry => {
    const p = profileMap.get(row.user_id)
    const avatarPath = p?.avatar_url ?? null
    return {
      ...row,
      full_name: p?.full_name || p?.display_name || row.full_name || row.member_id || 'Workspace User',
      member_id: p?.member_id || row.member_id || '',
      resolved_avatar_url: avatarPath ? (avatarMap.get(avatarPath) ?? null) : null,
    }
  }

  return {
    records: rawRecords.map(hydrate),
    totalCount: rowsRes.count ?? rawRecords.length,
    latestLogin: latestRaw ? hydrate(latestRaw) : null,
  }
}

export async function fetchActivityHistory(options?: {
  search?: string
  category?: string
  role?: 'all' | 'admin' | 'member' | 'system'
  fromDate?: string
  toDate?: string
  page?: number
  pageSize?: number
}): Promise<{
  records: ActivityLogEntry[]
  totalCount: number
}> {
  const page = Math.max(1, options?.page ?? 1)
  const pageSize = Math.max(1, Math.min(100, options?.pageSize ?? 20))
  const fromIdx = (page - 1) * pageSize
  const toIdx = fromIdx + pageSize - 1

  let query = supabase
    .from('activity_logs')
    .select('*', { count: 'exact' })
    .order('created_at', { ascending: false })

  if (options?.category && options.category !== 'all') {
    query = query.eq('category', options.category)
  }

  if (options?.role && options.role !== 'all') {
    query = query.eq('actor_role', options.role)
  }

  if (options?.fromDate) {
    query = query.gte('created_at', new Date(`${options.fromDate}T00:00:00`).toISOString())
  }

  if (options?.toDate) {
    query = query.lte('created_at', new Date(`${options.toDate}T23:59:59.999`).toISOString())
  }

  const cleanedSearch = sanitizeSearchTerm(options?.search ?? '')
  if (cleanedSearch) {
    query = query.or(
      `action.ilike.%${cleanedSearch}%,actor_name.ilike.%${cleanedSearch}%,actor_member_id.ilike.%${cleanedSearch}%,target_label.ilike.%${cleanedSearch}%`,
    )
  }

  const { data, error, count } = await query.range(fromIdx, toIdx)
  if (error) {
    throw new Error(error.message)
  }

  const rows = (data ?? []) as ActivityLog[]
  const actorIds = Array.from(
    new Set(rows.map((r) => r.user_id).filter((id): id is string => Boolean(id))),
  )

  const profileMap = new Map<string, Profile>()
  const avatarMap = new Map<string, string>()

  if (actorIds.length > 0) {
    const { data: profilesData } = await supabase
      .from('profiles')
      .select('id, member_id, full_name, display_name, avatar_url')
      .in('id', actorIds)

    const profileRows = (profilesData ?? []) as Profile[]
    for (const p of profileRows) {
      profileMap.set(p.id, p)
    }
    const resolved = await resolveAvatarMap(profileRows.map((p) => p.avatar_url))
    resolved.forEach((v, k) => avatarMap.set(k, v))
  }

  return {
    records: rows.map((row) => {
      const p = row.user_id ? profileMap.get(row.user_id) : undefined
      const avatarPath = p?.avatar_url ?? null
      return {
        ...row,
        actor_name:
          p?.full_name || p?.display_name || row.actor_name || row.actor_member_id || 'System',
        actor_member_id: p?.member_id || row.actor_member_id || '',
        resolved_avatar_url: avatarPath ? (avatarMap.get(avatarPath) ?? null) : null,
      }
    }),
    totalCount: count ?? rows.length,
  }
}

export async function fetchAuditCleanupJob(
  jobName: AuditCleanupJobName,
): Promise<AuditCleanupJob | null> {
  const { data, error } = await supabase
    .from('audit_cleanup_jobs')
    .select('*')
    .eq('job_name', jobName)
    .maybeSingle()

  if (error) {
    throw new Error(error.message)
  }

  return (data ?? null) as AuditCleanupJob | null
}

export interface AdminResetPasswordPayload {
  targetUserId: string
  mode: 'temporary_password' | 'recovery_email'
  temporaryPassword?: string
  requireChangeOnNextLogin?: boolean
  redirectTo?: string
}

export async function adminResetMemberPassword(payload: AdminResetPasswordPayload): Promise<{
  reset: boolean
  mode: 'temporary_password' | 'recovery_email'
  requireChangeOnNextLogin?: boolean
  targetMemberId?: string
  targetName?: string
}> {
  return callAdminEdgeWithSession<{
    reset: boolean
    mode: 'temporary_password' | 'recovery_email'
    requireChangeOnNextLogin?: boolean
    targetMemberId?: string
    targetName?: string
  }>('admin-manage-member', {
    action: 'reset_member_password',
    ...payload,
  })
}

export interface HistoryDeletePayload {
  historyCategory: HistoryCategory
  mode: HistoryDeletionScope
  ids?: string[]
  dateFrom?: string
  dateTo?: string
  reason?: string
  confirmPhrase?: string
}

export async function previewHistoryDeletion(
  payload: Omit<HistoryDeletePayload, 'reason' | 'confirmPhrase'>,
): Promise<number> {
  const res = await callAdminEdgeWithSession<{ previewCount?: number }>('admin-delete-history', {
    ...payload,
    previewOnly: true,
  })
  return res.previewCount ?? 0
}

export async function adminDeleteHistory(payload: HistoryDeletePayload): Promise<{
  deleted: boolean
  historyCategory: HistoryCategory
  mode: HistoryDeletionScope
  deletedCount: number
}> {
  return callAdminEdgeWithSession<{
    deleted: boolean
    historyCategory: HistoryCategory
    mode: HistoryDeletionScope
    deletedCount: number
  }>('admin-delete-history', { ...payload })
}

export async function fetchHistoryDeletionAudits(
  historyCategory?: HistoryCategory,
  limit = 15,
): Promise<HistoryDeletionAudit[]> {
  let query = supabase
    .from('history_deletion_audits')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit)

  if (historyCategory) {
    query = query.eq('history_category', historyCategory)
  }

  const { data, error } = await query
  if (error) {
    throw new Error(error.message)
  }
  return (data ?? []) as HistoryDeletionAudit[]
}

// ============================================================================
// Social Links (GitHub & LinkedIn)
// ============================================================================
export async function updateOwnSocialLinks(
  userId: string,
  githubUrl: string,
  linkedinUrl: string,
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({
      github_url: githubUrl.trim(),
      linkedin_url: linkedinUrl.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)

  if (error) {
    throw new Error(error.message)
  }
}

// ============================================================================
// Events Management & Automated Reminders
// ============================================================================
function buildScheduledRemindersForEvent(
  eventId: string,
  startsAt: Date,
  preparedMessage: string,
): Array<{
  event_id: string
  reminder_type: EventReminderType
  scheduled_for: string
  status: 'scheduled'
  delivery_channel: 'in_app'
  prepared_message: string
}> {
  const nowMs = Date.now()
  const sevenDaysBefore = new Date(startsAt.getTime() - 7 * 24 * 60 * 60 * 1000)
  const twoDaysBefore = new Date(startsAt.getTime() - 2 * 24 * 60 * 60 * 1000)

  const nightBefore = new Date(startsAt.getTime())
  nightBefore.setDate(nightBefore.getDate() - 1)
  nightBefore.setHours(20, 0, 0, 0)

  const candidates: Array<{ type: EventReminderType; date: Date }> = [
    { type: '7_days_before', date: sevenDaysBefore },
    { type: '2_days_before', date: twoDaysBefore },
    { type: 'night_before', date: nightBefore },
  ]

  return candidates.map((c) => {
    const scheduledDate = c.date.getTime() <= nowMs ? new Date(nowMs) : c.date
    return {
      event_id: eventId,
      reminder_type: c.type,
      scheduled_for: scheduledDate.toISOString(),
      status: 'scheduled' as const,
      delivery_channel: 'in_app' as const,
      prepared_message: preparedMessage,
    }
  })
}

export async function fetchEventsWithReminders(): Promise<EventWithReminders[]> {
  const [eventsRes, remindersRes] = await Promise.all([
    supabase.from('events').select('*').order('starts_at', { ascending: true }),
    supabase.from('event_reminders').select('*').order('scheduled_for', { ascending: true }),
  ])

  if (eventsRes.error) throw new Error(eventsRes.error.message)
  if (remindersRes.error) throw new Error(remindersRes.error.message)

  const reminderMap = new Map<string, EventReminder[]>()
  for (const rem of (remindersRes.data ?? []) as EventReminder[]) {
    const list = reminderMap.get(rem.event_id) ?? []
    list.push(rem)
    reminderMap.set(rem.event_id, list)
  }

  return ((eventsRes.data ?? []) as EventRecord[]).map((ev) => ({
    ...ev,
    reminders: reminderMap.get(ev.id) ?? [],
  }))
}

export async function createEventWithReminders(
  createdBy: string,
  payload: {
    title: string
    description: string
    event_date: string
    start_time: string
    end_time: string
    starts_at: string
    ends_at: string
    location: string
    instructions: string
    is_published: boolean
    retention_days?: number
  },
): Promise<EventRecord> {
  const nowMs = Date.now()
  const startsMs = new Date(payload.starts_at).getTime()
  const endsMs = new Date(payload.ends_at).getTime()
  const initialStatus =
    nowMs >= endsMs ? 'completed' : nowMs >= startsMs ? 'ongoing' : 'upcoming'

  const { data, error } = await supabase
    .from('events')
    .insert({
      title: payload.title.trim(),
      description: payload.description.trim(),
      event_date: payload.event_date,
      start_time: payload.start_time,
      end_time: payload.end_time,
      starts_at: payload.starts_at,
      ends_at: payload.ends_at,
      location: payload.location.trim(),
      instructions: payload.instructions.trim(),
      is_published: payload.is_published,
      status: initialStatus,
      completed_at: initialStatus === 'completed' ? new Date().toISOString() : null,
      retention_days: payload.retention_days ?? 90,
      created_by: createdBy,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  const event = data as EventRecord
  if (initialStatus === 'upcoming') {
    const preparedMessage = buildWhatsAppReminderMessage(event)
    const reminders = buildScheduledRemindersForEvent(
      event.id,
      new Date(payload.starts_at),
      preparedMessage,
    )
    if (reminders.length > 0) {
      await supabase
        .from('event_reminders')
        .upsert(reminders, { onConflict: 'event_id,reminder_type' })
      void triggerEventAutomation().catch(() => {})
    }
  }

  return event
}

export async function updateEventWithReminders(
  eventId: string,
  payload: {
    title: string
    description: string
    event_date: string
    start_time: string
    end_time: string
    starts_at: string
    ends_at: string
    location: string
    instructions: string
    is_published: boolean
    retention_days?: number
  },
): Promise<EventRecord> {
  const nowMs = Date.now()
  const startsMs = new Date(payload.starts_at).getTime()
  const endsMs = new Date(payload.ends_at).getTime()
  const nextStatus =
    nowMs >= endsMs ? 'completed' : nowMs >= startsMs ? 'ongoing' : 'upcoming'

  const { data, error } = await supabase
    .from('events')
    .update({
      title: payload.title.trim(),
      description: payload.description.trim(),
      event_date: payload.event_date,
      start_time: payload.start_time,
      end_time: payload.end_time,
      starts_at: payload.starts_at,
      ends_at: payload.ends_at,
      location: payload.location.trim(),
      instructions: payload.instructions.trim(),
      is_published: payload.is_published,
      status: nextStatus,
      completed_at: nextStatus === 'completed' ? new Date().toISOString() : null,
      retention_days: payload.retention_days ?? 90,
      updated_at: new Date().toISOString(),
    })
    .eq('id', eventId)
    .select('*')
    .single()

  if (error) throw new Error(error.message)

  const event = data as EventRecord
  const preparedMessage = buildWhatsAppReminderMessage(event)
  await supabase
    .from('event_reminders')
    .delete()
    .eq('event_id', eventId)
    .eq('status', 'scheduled')

  if (nextStatus === 'upcoming') {
    const reminders = buildScheduledRemindersForEvent(
      event.id,
      new Date(payload.starts_at),
      preparedMessage,
    )
    if (reminders.length > 0) {
      await supabase
        .from('event_reminders')
        .upsert(reminders, { onConflict: 'event_id,reminder_type', ignoreDuplicates: true })
      void triggerEventAutomation().catch(() => {})
    }
  }

  return event
}

export async function deleteEvent(eventId: string): Promise<void> {
  const { error } = await supabase.from('events').delete().eq('id', eventId)
  if (error) throw new Error(error.message)
}

export async function markWhatsAppReminderPreparedSent(
  eventId: string,
  preparedMessage: string,
): Promise<void> {
  const nowIso = new Date().toISOString()
  const { error } = await supabase.from('event_reminders').upsert(
    {
      event_id: eventId,
      reminder_type: 'manual_whatsapp',
      scheduled_for: nowIso,
      status: 'sent',
      delivery_channel: 'whatsapp_prepared',
      prepared_message: preparedMessage,
      sent_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'event_id,reminder_type' },
  )
  if (error) throw new Error(error.message)
}

export async function triggerEventAutomation(): Promise<{
  ongoingUpdated: number
  completedUpdated: number
  purgedCount: number
  remindersSent: number
  notificationsInserted: number
}> {
  return callAdminEdgeWithSession('process-event-reminders', { source: 'admin_ui' })
}

// ============================================================================
// In-App Notifications & Preferences
// ============================================================================
export async function fetchInAppNotifications(
  userId: string,
  limit = 40,
): Promise<InAppNotification[]> {
  const { data, error } = await supabase
    .from('in_app_notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) throw new Error(error.message)
  return (data ?? []) as InAppNotification[]
}

export async function markInAppNotificationRead(notificationId: string): Promise<void> {
  const { error } = await supabase
    .from('in_app_notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('id', notificationId)
  if (error) throw new Error(error.message)
}

export async function markAllInAppNotificationsRead(userId: string): Promise<void> {
  const { error } = await supabase
    .from('in_app_notifications')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('user_id', userId)
    .eq('is_read', false)
  if (error) throw new Error(error.message)
}

export async function deleteInAppNotification(notificationId: string): Promise<void> {
  const { data, error } = await supabase
    .from('in_app_notifications')
    .delete()
    .eq('id', notificationId)
    .select('id')

  if (error) throw new Error(error.message)
  if (!data || data.length === 0) {
    throw new Error('Notification deletion was not permitted or row was not found.')
  }
}

export async function updateNotificationPreferences(
  userId: string,
  prefs: NotificationPreferences,
): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({
      notification_preferences: prefs,
      updated_at: new Date().toISOString(),
    })
    .eq('id', userId)
  if (error) throw new Error(error.message)
}

// ============================================================================
// Private One-to-One Messaging & Audited Admin Access
// ============================================================================
export async function fetchPrivateConversation(
  currentUserId: string,
  peerUserId: string,
): Promise<PrivateMessage[]> {
  const { data, error } = await supabase
    .from('private_messages')
    .select('*')
    .or(
      `and(sender_id.eq.${currentUserId},recipient_id.eq.${peerUserId}),and(sender_id.eq.${peerUserId},recipient_id.eq.${currentUserId})`,
    )
    .order('created_at', { ascending: true })
    .limit(200)

  if (error) throw new Error(error.message)
  return (data ?? []) as PrivateMessage[]
}

export async function fetchUserPrivateMessages(
  currentUserId: string,
): Promise<PrivateMessage[]> {
  const { data, error } = await supabase
    .from('private_messages')
    .select('*')
    .or(`sender_id.eq.${currentUserId},recipient_id.eq.${currentUserId}`)
    .order('created_at', { ascending: false })
    .limit(300)

  if (error) throw new Error(error.message)
  return (data ?? []) as PrivateMessage[]
}

export async function sendPrivateMessage(
  senderId: string,
  recipientId: string,
  content: string,
): Promise<PrivateMessage> {
  const trimmed = content.trim()
  if (!trimmed) throw new Error('Message cannot be empty.')
  if (senderId === recipientId) {
    throw new Error('You cannot send a private message to yourself.')
  }

  const { data, error } = await supabase
    .from('private_messages')
    .insert({
      sender_id: senderId,
      recipient_id: recipientId,
      content: trimmed,
    })
    .select('*')
    .single()

  if (error) throw new Error(error.message)
  return data as PrivateMessage
}

export async function markPrivateConversationRead(
  currentUserId: string,
  peerUserId: string,
): Promise<void> {
  const { error } = await supabase
    .from('private_messages')
    .update({ is_read: true, read_at: new Date().toISOString() })
    .eq('sender_id', peerUserId)
    .eq('recipient_id', currentUserId)
    .eq('is_read', false)

  if (error) throw new Error(error.message)
}

export async function adminFetchPrivateMessages(options?: {
  memberId?: string
  otherMemberId?: string
  limit?: number
}): Promise<PrivateMessageAuditItem[]> {
  const { data, error } = await supabase.rpc('admin_fetch_private_messages', {
    p_member_id: options?.memberId?.trim() || null,
    p_other_member_id: options?.otherMemberId?.trim() || null,
    p_limit: options?.limit ?? 300,
  })

  if (error) throw new Error(error.message)
  return (data ?? []) as PrivateMessageAuditItem[]
}

export async function adminFetchPrivateConversationsSummary(): Promise<PrivateConversationSummary[]> {
  const { data, error } = await supabase.rpc('admin_get_private_conversations_summary')
  if (error) throw new Error(error.message)
  return (data ?? []) as PrivateConversationSummary[]
}

export async function adminDispatchEventReminder(
  reminderId: string,
  force = false,
): Promise<{
  success: boolean
  reminder_id: string
  event_id: string
  event_title: string
  notifications_dispatched: number
  sent_at: string
}> {
  const { data, error } = await supabase.rpc('admin_dispatch_event_reminder', {
    p_reminder_id: reminderId,
    p_force: force,
  })

  if (error) throw new Error(error.message)
  return data as {
    success: boolean
    reminder_id: string
    event_id: string
    event_title: string
    notifications_dispatched: number
    sent_at: string
  }
}

export async function fetchAvailableChatBackups(): Promise<ChatBackupSummary[]> {
  const { data, error } = await supabase.rpc('list_available_chat_backups')
  if (error) throw new Error(error.message)
  return (data ?? []) as ChatBackupSummary[]
}

export async function fetchUserChatBackup(backupId: string): Promise<UserChatBackupExport> {
  const { data, error } = await supabase.rpc('get_user_chat_backup', {
    p_backup_id: backupId,
  })
  if (error) throw new Error(error.message)
  return data as UserChatBackupExport
}

export async function restoreUserChatMessages(
  backupId: string,
  target: 'all' | 'group' | 'private' = 'all',
): Promise<{
  success: boolean
  backup_date: string
  group_messages_restored: number
  private_messages_restored: number
  total_restored: number
}> {
  const { data, error } = await supabase.rpc('restore_user_chat_messages', {
    p_backup_id: backupId,
    p_target: target,
  })
  if (error) throw new Error(error.message)
  return data as {
    success: boolean
    backup_date: string
    group_messages_restored: number
    private_messages_restored: number
    total_restored: number
  }
}

export async function adminRunChatBackup(force = true): Promise<{
  success: boolean
  backup_id?: string
  backup_date?: string
  status?: string
  total_group_messages?: number
  total_private_messages?: number
  skipped?: boolean
  message?: string
}> {
  const { data, error } = await supabase.rpc('run_scheduled_chat_backup', {
    p_force: force,
  })
  if (error) throw new Error(error.message)
  return data as {
    success: boolean
    backup_id?: string
    backup_date?: string
    status?: string
    total_group_messages?: number
    total_private_messages?: number
    skipped?: boolean
    message?: string
  }
}

export function triggerChatBackupDownload(backupData: UserChatBackupExport): void {
  const jsonStr = JSON.stringify(backupData, null, 2)
  const blob = new Blob([jsonStr], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `teamconnect-chat-backup-${backupData.backup_date}.json`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
