import { useEffect, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react'
import { Badge, Button, Modal } from '../ui'
import { adminResetMemberPassword } from '../../services/teamconnect'
import type { UserRole } from '../../types/auth'

export interface PasswordResetTarget {
  id: string
  member_id: string
  full_name: string
  display_name?: string | null
  email?: string
  auth_role?: UserRole
}

interface ResetMemberPasswordModalProps {
  isOpen: boolean
  onClose: () => void
  member: PasswordResetTarget | null
  onSuccess?: (message: string) => void
}

function generateStrongTemporaryPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%&*'
  const all = upper + lower + digits + symbols

  const pick = (pool: string) => {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    return pool[arr[0] % pool.length]
  }

  const chars = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(symbols),
  ]

  for (let i = chars.length; i < 12; i += 1) {
    chars.push(pick(all))
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    const j = arr[0] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }

  return chars.join('')
}

export default function ResetMemberPasswordModal({
  isOpen,
  onClose,
  member,
  onSuccess,
}: ResetMemberPasswordModalProps) {
  const [mode, setMode] = useState<'temporary_password' | 'recovery_email'>('temporary_password')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [requireChangeOnNextLogin, setRequireChangeOnNextLogin] = useState(true)
  const [copied, setCopied] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isOpen) {
      setMode('temporary_password')
      setTemporaryPassword('')
      setConfirmPassword('')
      setShowPassword(false)
      setRequireChangeOnNextLogin(true)
      setCopied(false)
      setError(null)
    }
  }, [isOpen, member?.id])

  const isTargetAdmin = member?.auth_role === 'admin'
  const hasMinLen = temporaryPassword.length >= 8
  const hasUpper = /[A-Z]/.test(temporaryPassword)
  const hasLower = /[a-z]/.test(temporaryPassword)
  const hasDigit = /[0-9]/.test(temporaryPassword)
  const passwordValid = hasMinLen && hasUpper && hasLower && hasDigit
  const passwordsMatch =
    temporaryPassword.length > 0 && temporaryPassword === confirmPassword

  const handleGenerate = () => {
    const next = generateStrongTemporaryPassword()
    setTemporaryPassword(next)
    setConfirmPassword(next)
    setShowPassword(true)
    setCopied(false)
    setError(null)
  }

  const handleCopy = async () => {
    if (!temporaryPassword) return
    try {
      await navigator.clipboard.writeText(temporaryPassword)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setError('Unable to copy automatically. Please copy the password manually.')
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!member) return

    if (isTargetAdmin) {
      setError('Administrator accounts cannot be reset from Member Password Management.')
      return
    }

    setError(null)

    if (mode === 'temporary_password') {
      if (!passwordValid) {
        setError(
          'Temporary password must be at least 8 characters and include uppercase, lowercase, and numeric characters.',
        )
        return
      }
      if (!passwordsMatch) {
        setError('Passwords do not match.')
        return
      }
    }

    setSubmitting(true)
    try {
      const result = await adminResetMemberPassword({
        targetUserId: member.id,
        mode,
        ...(mode === 'temporary_password'
          ? {
              temporaryPassword,
              requireChangeOnNextLogin,
            }
          : {
              redirectTo: `${window.location.origin}/reset-password`,
            }),
      })

      const label = member.full_name || member.display_name || member.member_id
      const msg =
        result.mode === 'recovery_email'
          ? `Password reset email link sent for ${label} (${member.member_id}).`
          : requireChangeOnNextLogin
            ? `Temporary password assigned for ${label} (${member.member_id}). They will be prompted to set a new password upon next sign-in.`
            : `Password updated for ${label} (${member.member_id}).`

      onSuccess?.(msg)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset member password.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      isSubmitting={submitting}
      title="Reset Member Password"
      maxWidth="lg"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="secondary" disabled={submitting} onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="resetMemberPasswordForm"
            disabled={
              submitting ||
              !member ||
              isTargetAdmin ||
              (mode === 'temporary_password' && (!passwordValid || !passwordsMatch))
            }
            icon={submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
          >
            {submitting
              ? 'Applying...'
              : mode === 'recovery_email'
                ? 'Send Password Reset Link'
                : 'Assign Temporary Password'}
          </Button>
        </div>
      }
    >
      {member && (
        <form id="resetMemberPasswordForm" onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-2xl border border-white/20 bg-white/8 px-3.5 py-3 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-cyan-200 uppercase tracking-wider">
                Selected Member
              </p>
              <p className="text-sm font-semibold text-white truncate">
                {member.full_name || member.display_name || member.member_id}
              </p>
              {member.email && (
                <p className="text-xs text-slate-300 truncate">{member.email}</p>
              )}
            </div>
            <Badge variant="info">
              <span className="font-mono shrink-0">{member.member_id}</span>
            </Badge>
          </div>

          {isTargetAdmin && (
            <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-start gap-2 text-xs text-rose-100">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <span>
                Administrator passwords cannot be changed from Member Password Management.
              </span>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-start gap-2 text-xs text-rose-100">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-300" />
              <span>{error}</span>
            </div>
          )}

          {/* Mode selector */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl border border-white/18 bg-slate-950/45">
            <button
              type="button"
              onClick={() => {
                setMode('temporary_password')
                setError(null)
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all ${
                mode === 'temporary_password'
                  ? 'bg-gradient-to-r from-violet-600/90 to-indigo-600/90 text-white border border-white/30 shadow-md'
                  : 'text-slate-300 hover:text-white hover:bg-white/8 border border-transparent'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              Temporary Password
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('recovery_email')
                setError(null)
              }}
              className={`px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-all ${
                mode === 'recovery_email'
                  ? 'bg-gradient-to-r from-violet-600/90 to-indigo-600/90 text-white border border-white/30 shadow-md'
                  : 'text-slate-300 hover:text-white hover:bg-white/8 border border-transparent'
              }`}
            >
              <Mail className="w-3.5 h-3.5" />
              Email Reset Link
            </button>
          </div>

          {mode === 'temporary_password' ? (
            <div className="space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-300">
                  Existing passwords are never stored or displayed.
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={<RefreshCw className="w-3.5 h-3.5" />}
                    onClick={handleGenerate}
                  >
                    Generate
                  </Button>
                  {temporaryPassword && (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      icon={copied ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                      onClick={() => void handleCopy()}
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </Button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="adminTempPw" className="block text-sm font-medium text-slate-100 mb-1">
                  New Temporary Password
                </label>
                <div className="relative">
                  <input
                    id="adminTempPw"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    value={temporaryPassword}
                    onChange={(e) => setTemporaryPassword(e.target.value)}
                    placeholder="Enter strong temporary password"
                    className="input-field pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-300 hover:text-white rounded-md"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="adminConfirmTempPw" className="block text-sm font-medium text-slate-100 mb-1">
                  Confirm Temporary Password
                </label>
                <input
                  id="adminConfirmTempPw"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter temporary password"
                  className="input-field"
                />
              </div>

              <div className="rounded-2xl border border-white/16 bg-slate-950/40 px-3 py-2.5 grid grid-cols-2 gap-1.5 text-[11px]">
                <span className={hasMinLen ? 'text-emerald-300' : 'text-slate-400'}>
                  • At least 8 characters
                </span>
                <span className={hasUpper ? 'text-emerald-300' : 'text-slate-400'}>
                  • One uppercase letter
                </span>
                <span className={hasLower ? 'text-emerald-300' : 'text-slate-400'}>
                  • One lowercase letter
                </span>
                <span className={hasDigit ? 'text-emerald-300' : 'text-slate-400'}>
                  • One numeric digit
                </span>
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl border border-cyan-300/25 bg-cyan-500/10 p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={requireChangeOnNextLogin}
                  onChange={(e) => setRequireChangeOnNextLogin(e.target.checked)}
                  className="mt-0.5 rounded border-white/40 bg-slate-900/70 text-cyan-400 focus:ring-cyan-400"
                />
                <span className="text-xs text-slate-100 leading-relaxed">
                  <strong className="text-white block">
                    Require password change on next login
                  </strong>
                  The member will be required to choose their own personal password immediately
                  after signing in with this temporary password.
                </span>
              </label>
            </div>
          ) : (
            <div className="rounded-2xl border border-white/18 bg-slate-950/40 p-4 space-y-2.5 text-xs text-slate-200 leading-relaxed">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ShieldCheck className="w-4 h-4 text-cyan-300" />
                Send Official Recovery Link
              </div>
              <p>
                TeamConnect will dispatch a time-limited password reset link directly to{' '}
                <strong className="text-white">
                  {member.email || 'the member’s verified email address'}
                </strong>
                . Their current password stays unchanged until they complete the reset link.
              </p>
            </div>
          )}
        </form>
      )}
    </Modal>
  )
}
