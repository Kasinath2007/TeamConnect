import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react'
import { Button, PasswordStrengthMeter } from '../components/ui'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { getDashboardPath } from '../types/auth'

export default function ResetPassword() {
  const { user, profile, role, updatePassword, signOut } = useAuth()
  const navigate = useNavigate()

  const isForcedReset = Boolean(profile?.must_change_password)

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  // Recovery session resolution states
  const [verifying, setVerifying] = useState(true)
  const [hasValidSession, setHasValidSession] = useState(false)
  const [recoveryError, setRecoveryError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    function parseUrlParams() {
      const hashStr = window.location.hash.startsWith('#')
        ? window.location.hash.substring(1)
        : window.location.hash
      const hashParams = new URLSearchParams(hashStr)
      const searchParams = new URLSearchParams(window.location.search)

      const error = hashParams.get('error') || searchParams.get('error')
      const errorCode = hashParams.get('error_code') || searchParams.get('error_code')
      const errorDescription =
        hashParams.get('error_description') || searchParams.get('error_description')

      const isRecovery =
        hashParams.get('type') === 'recovery' ||
        searchParams.get('type') === 'recovery' ||
        window.location.hash.includes('type=recovery')

      const hasAccessToken = Boolean(hashParams.get('access_token'))
      const hasCode = Boolean(searchParams.get('code'))

      return {
        error,
        errorCode,
        errorDescription,
        isRecovery,
        hasAccessToken,
        hasCode,
      }
    }

    async function initRecovery() {
      const urlInfo = parseUrlParams()

      if (urlInfo.errorCode || urlInfo.errorDescription) {
        if (!isMounted) return
        if (
          urlInfo.errorCode === 'otp_expired' ||
          /expired|invalid/i.test(urlInfo.errorDescription || '')
        ) {
          setRecoveryError(
            'This password reset link has expired or has already been used. Please request a new password reset link.',
          )
        } else {
          setRecoveryError(
            decodeURIComponent(
              urlInfo.errorDescription || 'Authentication error processing recovery link.',
            ),
          )
        }
        setVerifying(false)
        return
      }

      // Check current session from Supabase client
      const {
        data: { session },
      } = await supabase.auth.getSession()

      if (!isMounted) return

      if (session) {
        setHasValidSession(true)
        setVerifying(false)
        return
      }

      // If URL has recovery tokens or auth code, wait for listener
      if (urlInfo.isRecovery || urlInfo.hasAccessToken || urlInfo.hasCode) {
        // Will be caught by onAuthStateChange
      } else {
        setVerifying(false)
      }
    }

    void initRecovery()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return

      if (
        event === 'PASSWORD_RECOVERY' ||
        (session && (event === 'SIGNED_IN' || event === 'USER_UPDATED'))
      ) {
        setHasValidSession(true)
        setVerifying(false)
        setRecoveryError(null)
      }
    })

    // Safety timeout: stop spinner after 3 seconds
    const timer = setTimeout(() => {
      if (isMounted) {
        setVerifying(false)
      }
    }, 3000)

    return () => {
      isMounted = false
      subscription.unsubscribe()
      clearTimeout(timer)
    }
  }, [])

  // If user is already authenticated in context (e.g. forced password change), mark valid
  useEffect(() => {
    if (user) {
      setHasValidSession(true)
      setVerifying(false)
    }
  }, [user])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    if (password.length < 8) {
      setError('Password must be at least 8 characters long.')
      return
    }

    if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
      setError('Password must include uppercase, lowercase, and numeric characters.')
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

    // Complete recovery: if email reset, sign out and redirect to login with success state
    setTimeout(async () => {
      if (wasForced && role) {
        navigate(getDashboardPath(role), { replace: true })
      } else {
        await signOut()
        navigate('/login', {
          replace: true,
          state: { passwordResetSuccess: true },
        })
      }
    }, 1500)
  }

  return (
    <div className="min-h-screen liquid-canvas relative overflow-hidden flex items-center justify-center p-4 text-white">
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="liquid-orb absolute -top-24 -left-24 w-96 h-96 rounded-full bg-violet-600/35 blur-[110px]" />
        <div
          className="liquid-orb absolute bottom-0 right-0 w-96 h-96 rounded-full bg-cyan-400/25 blur-[110px]"
          style={{ animationDelay: '-6s' }}
        />
      </div>

      <div className="relative z-10 w-full max-w-md glass-surface rounded-[30px] p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-violet-500 to-indigo-600 border border-white/40 text-white flex items-center justify-center shadow-[0_8px_20px_rgba(109,74,255,0.5)]">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                {isForcedReset ? 'Change Temporary Password' : 'Set New Password'}
              </h1>
              <p className="text-xs text-slate-200">
                {isForcedReset
                  ? 'Required before continuing to your Team Connect workspace'
                  : 'Enter your new confidential password'}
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
              {profile?.member_id ? ` (${profile.member_id})` : ''}. Please create a strong
              personal password to protect your account.
            </span>
          </div>
        )}

        {/* State 1: Updating completed successfully */}
        {done ? (
          <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-sm text-emerald-100 space-y-2">
            <div className="flex items-center gap-2 font-semibold text-white">
              <CheckCircle2 className="w-5 h-5 text-emerald-300" />
              Password updated successfully!
            </div>
            <p>
              {isForcedReset && role
                ? 'Redirecting you to your workspace...'
                : 'Signing in with your new password... Redirecting to login.'}
            </p>
          </div>
        ) : verifying ? (
          /* State 2: Validating recovery token */
          <div className="p-6 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-cyan-300 mx-auto" />
            <p className="text-sm text-slate-200">Verifying password recovery session...</p>
          </div>
        ) : recoveryError ? (
          /* State 3: Expired or invalid recovery link */
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-start gap-2.5 text-sm text-rose-100 leading-relaxed">
              <AlertCircle className="w-5 h-5 text-rose-300 shrink-0 mt-0.5" />
              <span>{recoveryError}</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                variant="primary"
                className="w-full"
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={() =>
                  navigate('/login', {
                    replace: true,
                    state: { openResetModal: true },
                  })
                }
              >
                Request New Link
              </Button>
              <Link to="/login" className="w-full">
                <Button variant="secondary" className="w-full">
                  Back to Login
                </Button>
              </Link>
            </div>
          </div>
        ) : !hasValidSession && !user ? (
          /* State 4: Direct visit without link */
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-amber-500/18 border border-amber-300/45 text-sm text-amber-100 leading-relaxed">
              No active recovery session was found. Please open the password reset link sent to your
              registered email address.
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <Button
                variant="primary"
                className="w-full"
                icon={<RefreshCw className="w-4 h-4" />}
                onClick={() =>
                  navigate('/login', {
                    replace: true,
                    state: { openResetModal: true },
                  })
                }
              >
                Request Reset Link
              </Button>
              <Link to="/login" className="w-full">
                <Button variant="secondary" className="w-full">
                  Back to Login
                </Button>
              </Link>
            </div>
          </div>
        ) : (
          /* State 5: Active recovery session - show reset password form */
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
              <div className="relative">
                <input
                  id="resetNewPw"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 chars, upper, lower & number"
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <PasswordStrengthMeter password={password} />
            </div>

            <div>
              <label
                htmlFor="resetConfirmPw"
                className="block text-sm font-medium text-slate-100 mb-1"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="resetConfirmPw"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  minLength={8}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="input-field pr-10"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-300 hover:text-white"
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                  aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="text-xs text-slate-300 space-y-1 bg-white/5 p-3 rounded-xl border border-white/10">
              <p className="font-semibold text-slate-200">Password requirements:</p>
              <ul className="list-disc list-inside space-y-0.5 text-slate-300">
                <li className={password.length >= 8 ? 'text-emerald-300' : ''}>
                  At least 8 characters
                </li>
                <li className={/[A-Z]/.test(password) && /[a-z]/.test(password) ? 'text-emerald-300' : ''}>
                  Both uppercase and lowercase letters
                </li>
                <li className={/[0-9]/.test(password) ? 'text-emerald-300' : ''}>
                  At least one numeric digit
                </li>
              </ul>
            </div>

            <Button
              type="submit"
              className="w-full"
              disabled={submitting}
              icon={submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : undefined}
            >
              {submitting ? 'Updating Password...' : 'Update Password'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
