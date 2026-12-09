import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Shield, Users } from 'lucide-react'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Modal,
  PageLoadingSkeleton,
  ToastBanner,
} from '../components/ui'
import { SplitReveal } from '../components/animations'
import { useAuth } from '../hooks/useAuth'
import { createOrganizationalRole, fetchRoles } from '../services/teamconnect'
import type { RoleSummary } from '../types/database'

export default function Roles() {
  const { user, role } = useAuth()
  const isAdmin = role === 'admin'

  const [roles, setRoles] = useState<RoleSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [responsibilities, setResponsibilities] = useState('')
  const [saving, setSaving] = useState(false)

  const loadRoles = useCallback(async () => {
    try {
      setError(null)
      const list = await fetchRoles()
      setRoles(list)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load organizational roles.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadRoles()
  }, [loadRoles])

  async function handleCreateRole(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user || !name.trim()) return

    try {
      setSaving(true)
      setError(null)
      await createOrganizationalRole(user.id, { name, description, responsibilities })
      setName('')
      setDescription('')
      setResponsibilities('')
      setModalOpen(false)
      await loadRoles()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create organizational role.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <SplitReveal as="h1" className="section-title" text="Organizational Roles" />
          <p className="section-subtitle mt-1">
            Functional team roles and responsibilities (separate from Admin/Member authentication access).
          </p>
        </div>
        {isAdmin && (
          <Button icon={<Plus className="w-4 h-4" />} onClick={() => setModalOpen(true)}>
            Add Role
          </Button>
        )}
      </div>

      {error && (
        <ToastBanner variant="error" message={error} onDismiss={() => setError(null)} />
      )}

      {loading ? (
        <PageLoadingSkeleton cards={3} />
      ) : roles.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Shield className="w-7 h-7" />}
            title="No organizational roles yet"
            description="Create functional roles like Developer, Designer, or Project Manager."
            action={
              isAdmin ? (
                <Button icon={<Plus className="w-4 h-4" />} onClick={() => setModalOpen(true)}>
                  Add Role
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {roles.map((orgRole) => (
            <Link key={orgRole.id} to={`/roles/${orgRole.id}`} className="block">
              <Card hover className="h-full flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="w-11 h-11 bg-gradient-to-br from-violet-400/35 to-cyan-400/25 border border-white/35 rounded-2xl flex items-center justify-center text-cyan-100">
                      <Shield className="w-5 h-5" />
                    </div>
                    <Badge variant="info">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {orgRole.memberCount} assigned
                      </span>
                    </Badge>
                  </div>
                  <h3 className="text-lg font-semibold text-white mb-1">{orgRole.name}</h3>
                  <p className="text-sm text-slate-200 line-clamp-2">
                    {orgRole.description || 'No description provided.'}
                  </p>
                </div>
                <p className="text-xs font-medium text-cyan-200 pt-3 border-t border-white/15">
                  View responsibilities &amp; assigned members →
                </p>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Create Role Modal (Admin) */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Organizational Role"
        subtitle="Define a functional role and its responsibilities."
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
            <Button type="submit" form="create-role-form" disabled={saving || !name.trim()}>
              {saving ? 'Saving...' : 'Create Role'}
            </Button>
          </div>
        }
      >
        <form id="create-role-form" onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label htmlFor="roleName" className="block text-sm font-medium text-slate-100 mb-1">
              Role Name *
            </label>
            <input
              id="roleName"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="QA Engineer"
              className="input-field"
            />
          </div>

          <div>
            <label htmlFor="roleDesc" className="block text-sm font-medium text-slate-100 mb-1">
              Description
            </label>
            <textarea
              id="roleDesc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Summary of what this role does..."
              className="input-field resize-none"
            />
          </div>

          <div>
            <label htmlFor="roleResp" className="block text-sm font-medium text-slate-100 mb-1">
              Responsibilities
            </label>
            <textarea
              id="roleResp"
              rows={3}
              value={responsibilities}
              onChange={(e) => setResponsibilities(e.target.value)}
              placeholder="Key duties and expectations..."
              className="input-field resize-none"
            />
          </div>
        </form>
      </Modal>
    </div>
  )
}
