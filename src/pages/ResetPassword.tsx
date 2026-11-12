import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, KeyRound, Loader2, LogOut, ShieldAlert } from 'lucide-react'
import { Button } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { getDashboardPath } from '../types/auth'

export default function ResetPassword() {
  const { user, profile, role, updatePassword, signOut } = useAuth()
  const navigate = useNavigate()

  const isForcedReset = Boolean(profile?.must_change_password)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (
      password.length < 8 ||
      !/[A-Z]/.test(password) ||
      !/[a-z]/.test(password) ||
      !/[0-9]/.test(password)
    ) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, and numeric characters.',
      )
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    const wasForced = isForcedReset
    setSubmitting(true)
    const result = await updatePassword(password)
    setSubmitting(false)

    if (result.error) {
      setError(result.error)
      return
    }

    setDone(true)
    setTimeout(() => {
      if (wasForced && role) {
        navigate(getDashboardPath(role), { replace: true })
      } else {
        navigate('/login', { replace: true })
      }
    }, 1500)
  }

  return (
    <div className="min-h-screen liquid-canvas relative overflow-hidden flex items-center justify-center p-4 text-white">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="liquid-orb absolute -top-24 -left-24 w-96 h-96 rounded-full bg-violet-600/35 blur-[110px]" />
        <div className="liquid-orb absolute bottom-0 right-0 w-96 h-96 rounded-full bg-cyan-400/25 blur-[110px]" style={{ animationDelay: '-6s' }} />
      </div>

      <div className="relative z-10 w-full max-w-md glass-surface rounded-[30px] p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 border border-white/40 text-white flex items-center justify-center shadow-[0_8px_20px_rgba(109,74,255,0.5)]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                {isForcedReset ? 'Change Temporary Password' : 'Reset Password'}
              </h1>
              <p className="text-xs text-slate-200">
                {isForcedReset
                  ? 'Required before continuing to your Team Connect workspace'
                  : 'Set a new password for your Team Connect account'}
              </p>
            </div>
          </div>
          {isForcedReset && user && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={<LogOut className="w-3.5 h-3.5" />}
              onClick={() => void signOut()}
            >
              Sign out
            </Button>
          )}
        </div>

        {isForcedReset && !done && (
          <div className="p-3.5 rounded-2xl bg-amber-500/18 border border-amber-300/45 flex items-start gap-2.5 text-xs text-amber-100 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <span>
              An administrator assigned a temporary password for your account
              {profile?.member_id ? ` (${profile.member_id})` : ''}. Please create a strong personal
              password to protect your account.
            </span>
          </div>
        )}

        {done ? (
          <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-sm text-emerald-100 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-white">
              <CheckCircle2 className="w-4 h-4 text-emerald-300" />
              Password updated successfully!
            </div>
            <p>
              {role ? 'Redirecting you to your workspace...' : 'Redirecting you to the sign-in page...'}
            </p>
          </div>
        ) : !user ? (
          <div className="space-y-4">
            <p className="text-sm text-slate-200">
              Open the password recovery link sent to your email address to reset your password.
            </p>
            <Link to="/login">
              <Button variant="secondary" className="w-full">
                Back to Login
              </Button>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-center gap-2 text-sm text-rose-100">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label htmlFor="resetNewPw" className="block text-sm font-medium text-slate-100 mb-1">
                New Password
              </label>
              <input
                id="resetNewPw"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 chars, upper, lower & number"
                className="input-field"
              />
            </div>

            <div>
              <label htmlFor="resetConfirmPw" className="block text-sm font-medium text-slate-100 mb-1">
                Confirm New Password
              </label>
              <input
                id="resetConfirmPw"
                type="password"
                autoComplete="new-password"
                minLength={8}
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="input-field"
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={submitting}
              icon={submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
