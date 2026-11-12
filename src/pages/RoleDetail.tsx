import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  Edit3,
  Shield,
  Trash2,
  Users,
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
  deleteOrganizationalRole,
  fetchMemberDirectory,
  fetchRoleDetail,
  setRoleAssignedMembers,
  updateOrganizationalRole,
  type RoleDetailData,
} from '../services/teamconnect'
import type { MemberDirectoryItem } from '../types/database'

export default function RoleDetail() {
  const { id } = useParams<{ id: string }>()
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'
  const navigate = useNavigate()

  const [detail, setDetail] = useState<RoleDetailData | null>(null)
  const [allMembers, setAllMembers] = useState<MemberDirectoryItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)

  const [editOpen, setEditOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [responsibilities, setResponsibilities] = useState('')
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [savingMembers, setSavingMembers] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const loadData = useCallback(async () => {
    if (!id) return
    try {
      setError(null)
      const [roleData, memberList] = await Promise.all([
        fetchRoleDetail(id),
        isAdmin ? fetchMemberDirectory({ includeAllStatuses: false }) : Promise.resolve([]),
      ])
      setDetail(roleData)
      setAllMembers(memberList)
      if (roleData) {
        setName(roleData.role.name)
        setDescription(roleData.role.description)
        setResponsibilities(roleData.role.responsibilities)
        setSelectedUserIds(roleData.members.map((m) => m.profile.id))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load role details.')
    } finally {
      setLoading(false)
    }
  }, [id, isAdmin])

  useEffect(() => {
    void loadData()
  }, [loadData])

  function toggleMember(memberId: string) {
    setSelectedUserIds((prev) =>
      prev.includes(memberId) ? prev.filter((item) => item !== memberId) : [...prev, memberId],
    )
  }

  async function handleSaveRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !detail || !name.trim()) return

    try {
      setSaving(true)
      setError(null)
      setSuccessMessage(null)
      await updateOrganizationalRole(user.id, detail.role.id, {
        name,
        description,
        responsibilities,
      })
      setEditOpen(false)
      await loadData()
      setSuccessMessage('Role details updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.')
    } finally {
      setSaving(false)
    }
  }

  async function handleSaveAssignedMembers() {
    if (!user || !detail) return
    try {
      setSavingMembers(true)
      setError(null)
      setSuccessMessage(null)
      await setRoleAssignedMembers(user.id, detail.role.id, detail.role.name, selectedUserIds)
      await loadData()
      setSuccessMessage('Role member assignments updated.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update member assignments.')
    } finally {
      setSavingMembers(false)
    }
  }

  async function handleDeleteRole() {
    if (!user || !detail) return
    try {
      setDeleting(true)
      await deleteOrganizationalRole(user.id, detail.role.id, detail.role.name)
      navigate('/roles', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete role.')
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
        <p className="text-lg font-semibold text-white">Organizational role not found</p>
        <Link to="/roles">
          <Button variant="secondary" icon={<ArrowLeft className="w-4 h-4" />}>
            Back to Roles
          </Button>
        </Link>
      </Card>
    )
  }

  const { role: orgRole, members } = detail

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/roles"
          className="inline-flex items-center gap-2 text-sm font-medium text-cyan-200 hover:text-white transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Roles
        </Link>

        {isAdmin && (
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              icon={<Edit3 className="w-4 h-4" />}
              onClick={() => setEditOpen(true)}
            >
              Edit Role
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

      {successMessage && (
        <ToastBanner variant="success" message={successMessage} onDismiss={() => setSuccessMessage(null)} />
      )}

      <Card variant="iridescent">
        <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 text-cyan-100 flex items-center justify-center">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">{orgRole.name}</h1>
              <p className="text-sm text-slate-200">Organizational Role</p>
            </div>
          </div>
          <Badge variant="info">{members.length} assigned members</Badge>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/20">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-1.5">
              Description
            </h2>
            <p className="text-sm text-slate-100 leading-relaxed">
              {orgRole.description || 'No description provided.'}
            </p>
          </div>
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-cyan-200 mb-1.5">
              Responsibilities
            </h2>
            <p className="text-sm text-slate-100 leading-relaxed">
              {orgRole.responsibilities || 'No responsibilities specified.'}
            </p>
          </div>
        </div>
      </Card>

      <div className={`grid grid-cols-1 ${isAdmin ? 'lg:grid-cols-3' : ''} gap-6`}>
        <Card className={isAdmin ? 'lg:col-span-2' : ''}>
          <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-200" />
            Members Assigned to {orgRole.name} ({members.length})
          </h2>
          {members.length > 0 ? (
            <div className="space-y-3">
              {members.map((m) => {
                const mName = m.profile.full_name || m.profile.display_name || m.profile.member_id
                return (
                  <div
                    key={m.profile.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl glass-subcard"
                  >
                    <Link
                      to={`/members/${m.profile.id}`}
                      className="flex items-center gap-3 min-w-0"
                    >
                      <Avatar
                        name={mName}
                        src={m.profile.resolved_avatar_url ?? undefined}
                        size="md"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-white hover:underline truncate">
                          {mName}
                        </p>
                        <p className="text-xs text-slate-200">
                          {m.profile.member_id}
                          {m.profile.department ? ` • ${m.profile.department}` : ''}
                        </p>
                      </div>
                    </Link>

                    <div className="flex flex-wrap items-center gap-2">
                      {m.teams.length > 0 ? (
                        m.teams.map((t) => (
                          <Link key={t.id} to={`/teams/${t.id}`}>
                            <Badge variant="default">{t.name}</Badge>
                          </Link>
                        ))
                      ) : (
                        <span className="text-xs text-slate-300">No team</span>
                      )}
                      <Link
                        to={`/members/${m.profile.id}`}
                        className="text-xs font-medium text-cyan-200 hover:text-white ml-2"
                      >
                        Profile →
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
            <p className="text-sm text-slate-200">No members are currently assigned this role.</p>
          )}
        </Card>

        {isAdmin && (
          <Card>
            <h2 className="text-lg font-semibold text-white mb-3">
              Assign Members
            </h2>
            <p className="text-xs text-slate-200 mb-3">
              Select approved members to assign to <strong className="text-white">{orgRole.name}</strong>.
            </p>
            <div className="max-h-72 overflow-y-auto border border-white/20 rounded-2xl bg-white/10 p-3 space-y-2 mb-4">
              {allMembers.map((m) => (
                <label
                  key={m.id}
                  className="flex items-center gap-2.5 text-sm text-white cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={selectedUserIds.includes(m.id)}
                    onChange={() => toggleMember(m.id)}
                    className="rounded border-white/40 text-violet-500 accent-violet-400"
                  />
                  <span className="truncate">
                    {m.full_name || m.member_id}{' '}
                    <span className="text-xs text-slate-300">({m.member_id})</span>
                  </span>
                </label>
              ))}
            </div>
            <Button
              size="sm"
              className="w-full"
              disabled={savingMembers}
              onClick={() => void handleSaveAssignedMembers()}
            >
              {savingMembers ? 'Assigning...' : 'Assign Members'}
            </Button>
          </Card>
        )}
      </div>

      {/* Edit Role Modal (Admin) */}
      <Modal
        isOpen={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Organizational Role"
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
            <Button type="submit" form="edit-role-detail-form" disabled={saving || !name.trim()}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        }
      >
        <form id="edit-role-detail-form" onSubmit={handleSaveRole} className="space-y-4">
          <div>
            <label htmlFor="editRoleName" className="block text-sm font-medium text-slate-100 mb-1">
              Role Name *
            </label>
            <input
              id="editRoleName"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="editRoleDesc" className="block text-sm font-medium text-slate-100 mb-1">
              Description
            </label>
            <textarea
              id="editRoleDesc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field resize-none"
            />
          </div>

          <div>
            <label htmlFor="editRoleResp" className="block text-sm font-medium text-slate-100 mb-1">
              Responsibilities
            </label>
            <textarea
              id="editRoleResp"
              rows={3}
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              className="input-field resize-none"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={handleDeleteRole}
        title="Delete Organizational Role"
        recordLabel={orgRole.name}
        description="Only unused roles can be deleted. Unassign any assigned members first."
        loading={deleting}
      />
    </div>
  )
}
