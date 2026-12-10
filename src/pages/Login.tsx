import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  BadgeCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  IdCard,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  UserPlus,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { fetchLoginAppearance } from '../services/teamconnect'
import { getDashboardPath } from '../types/auth'
import { BrandLogo, Button, LoginDisplayPhotoFrame, Modal } from '../components/ui'
import AuroraBackground from '../components/auth/AuroraBackground'

type LoginTab = 'member' | 'admin'

interface LoginLocationState {
  registeredMemberId?: string
  emailConfirmationRequired?: boolean
  teamJoined?: boolean
  teamError?: string | null
  passwordResetSuccess?: boolean
  openResetModal?: boolean
}

const WELCOME_TEXT = 'Welcome back to TeamConnect'

export default function Login() {
  const {
    user,
    role,
    loading,
    roleError,
    signInAdmin,
    signInMember,
    requestPasswordReset,
    signOut,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = (location.state as LoginLocationState | null) ?? null

  const [activeTab, setActiveTab] = useState<LoginTab>('member')
  const [memberId, setMemberId] = useState(locationState?.registeredMemberId ?? '')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [loginSuccess, setLoginSuccess] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [displayImageUrl, setDisplayImageUrl] = useState<string | null>(null)

  const [resetOpen, setResetOpen] = useState(false)
  const [resetEmail, setResetEmail] = useState('')
  const [resetSubmitting, setResetSubmitting] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)
  const [resetSent, setResetSent] = useState(false)

  useEffect(() => {
    void fetchLoginAppearance().then((setting) => {
      setDisplayImageUrl(setting.display_image_url)
    })
  }, [])

  useEffect(() => {
    if (locationState?.registeredMemberId) {
      setActiveTab('member')
      setMemberId(locationState.registeredMemberId)
    }
    if (locationState?.passwordResetSuccess) {
      setActiveTab('admin')
    }
    if (locationState?.openResetModal) {
      setResetOpen(true)
    }
  }, [
    locationState?.registeredMemberId,
    locationState?.passwordResetSuccess,
    locationState?.openResetModal,
  ])

  useEffect(() => {
    const hash = window.location.hash
    const search = window.location.search
    if (hash.includes('type=recovery') || search.includes('type=recovery')) {
      navigate(`/reset-password${hash}${search}`, { replace: true })
    }
  }, [navigate])

  if (!loading && user && role && !loginSuccess) {
    const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
    const destination = fromPath?.pathname
      ? `${fromPath.pathname}${fromPath.search || ''}`
      : getDashboardPath(role)
    return <Navigate to={destination} replace />
  }

  function handleTabChange(nextTab: LoginTab) {
    if (submitting || loginSuccess) return
    setActiveTab(nextTab)
    setFormError(null)
    setPassword('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || loginSuccess) return
    setFormError(null)

    if (activeTab === 'admin') {
      const trimmedEmail = email.trim()
      if (!trimmedEmail || !password) {
        setFormError('Please enter both your administrator email and password.')
        return
      }

      setSubmitting(true)
      const result = await signInAdmin(trimmedEmail, password)
      setSubmitting(false)

      if (result.error) {
        setFormError(result.error)
        return
      }

      if (result.role) {
        setLoginSuccess(true)
        const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
        const destination = fromPath?.pathname
          ? `${fromPath.pathname}${fromPath.search || ''}`
          : getDashboardPath(result.role)
        navigate(destination, { replace: true })
      }
      return
    }

    const normalizedMemberId = memberId.trim().toUpperCase()
    if (!normalizedMemberId || !password) {
      setFormError('Please enter both your Member ID and password.')
      return
    }

    setSubmitting(true)
    const result = await signInMember(normalizedMemberId, password)
    setSubmitting(false)

    if (result.error) {
      setFormError(result.error)
      return
    }

    if (result.role) {
      setLoginSuccess(true)
      const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
      const destination = fromPath?.pathname
        ? `${fromPath.pathname}${fromPath.search || ''}`
        : getDashboardPath(result.role)
      navigate(destination, { replace: true })
    }
  }

  async function handleResetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResetError(null)
    setResetSent(false)

    const trimmed = resetEmail.trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setResetError('Please enter a valid email address.')
      return
    }

    setResetSubmitting(true)
    const result = await requestPasswordReset(trimmed)
    setResetSubmitting(false)

    if (result.error) {
      setResetError(result.error)
      return
    }
    setResetSent(true)
  }

  const activeError = formError ?? roleError

  return (
    <div className="min-h-screen relative overflow-hidden flex items-center justify-center px-4 py-8 sm:px-6 sm:py-12 text-white">
      <AuroraBackground />

      <main className="relative z-10 w-full max-w-[27.5rem]">
        <div className="aurora-glass-card rounded-[28px] p-6 sm:p-8">
          {/* Logo & Animated Welcome Header */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="mb-4">
              <BrandLogo
                variant="dark"
                maxSize={52}
                titleClassName="text-lg font-semibold tracking-tight text-white"
              />
            </div>

            <p
              aria-label={WELCOME_TEXT}
              className="text-xs sm:text-sm font-medium text-cyan-200/95 tracking-wide mb-1.5"
            >
              {WELCOME_TEXT.split('').map((char, idx) => (
                <span
                  key={`${char}-${idx}`}
                  aria-hidden="true"
                  className="aurora-char-enter"
                  style={{ animationDelay: `${0.06 + idx * 0.018}s` }}
                >
                  {char === ' ' ? '\u00A0' : char}
                </span>
              ))}
            </p>

            <h1 className="aurora-heading-enter aurora-heading-glow text-2xl sm:text-[1.75rem] font-semibold tracking-tight leading-tight text-white">
              Sign in to your workspace
            </h1>
          </div>

          {displayImageUrl && (
            <div className="mb-5 aurora-field-enter" style={{ animationDelay: '0.12s' }}>
              <LoginDisplayPhotoFrame
                src={displayImageUrl}
                alt="Team Connect workspace showcase"
                compact
              />
            </div>
          )}

          {locationState?.registeredMemberId && (
            <div
              role="status"
              className="mb-5 p-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-sm text-emerald-100 space-y-1.5"
            >
              <div className="flex items-center gap-2 font-semibold text-white">
                <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                Registration successful!
              </div>
              <p>
                Your Member ID is{' '}
                <span className="font-mono font-bold tracking-wide px-2 py-0.5 rounded-lg glass-active-lens text-white">
                  {locationState.registeredMemberId}
                </span>
                . Use this Member ID and your password on the{' '}
                <strong className="text-white">Member Login</strong> tab to sign in.
              </p>
              <p className="text-xs text-emerald-100">
                {locationState.emailConfirmationRequired
                  ? 'Your account is approved! Please confirm your email address via the link sent to your inbox, then sign in.'
                  : 'Your account is active and automatically approved. Sign in below to access your Member Dashboard.'}
              </p>
              {locationState.teamError && (
                <p className="text-xs text-amber-100 bg-amber-500/20 border border-amber-300/40 rounded-xl p-2">
                  {locationState.teamError}
                </p>
              )}
            </div>
          )}

          {/* Segmented Role Switcher */}
          <div
            role="tablist"
            aria-label="Login role selector"
            className="aurora-field-enter relative grid grid-cols-2 gap-1.5 p-1.5 rounded-full bg-white/[0.08] border border-white/15 mb-5"
            style={{ animationDelay: '0.12s' }}
          >
            <span
              aria-hidden="true"
              className="tc-nav-indicator z-0"
              style={{
                top: '0.375rem',
                bottom: '0.375rem',
                left: '0.375rem',
                width: 'calc(50% - 0.5625rem)',
                transform:
                  activeTab === 'member'
                    ? 'translate3d(0, 0, 0)'
                    : 'translate3d(calc(100% + 0.375rem), 0, 0)',
              }}
            />
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'member'}
              onClick={() => handleTabChange('member')}
              disabled={submitting || loginSuccess}
              className={`group relative z-10 tc-nav-pressable flex items-center justify-center gap-2 py-2.5 px-2.5 sm:px-3 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                activeTab === 'member'
                  ? 'text-white font-semibold'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
            >
              <BadgeCheck className="w-4 h-4 shrink-0 tc-icon-interactive" />
              Member Login
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'admin'}
              onClick={() => handleTabChange('admin')}
              disabled={submitting || loginSuccess}
              className={`group relative z-10 tc-nav-pressable flex items-center justify-center gap-2 py-2.5 px-2.5 sm:px-3 rounded-full text-xs sm:text-sm font-medium whitespace-nowrap transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
                activeTab === 'admin'
                  ? 'text-white font-semibold'
                  : 'text-slate-200 hover:text-white hover:bg-white/10'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0 tc-icon-interactive" />
              Admin Login
            </button>
          </div>

          {locationState?.passwordResetSuccess && (
            <div
              role="status"
              className="mb-5 p-3.5 rounded-2xl bg-emerald-500/20 border border-emerald-300/45 flex items-start gap-2.5 text-sm text-emerald-100"
            >
              <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5 text-emerald-300" />
              <span>
                Your password has been updated successfully! Please sign in with your new password.
              </span>
            </div>
          )}

          {activeError && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-2xl bg-rose-500/20 border border-rose-300/45 flex items-start gap-2.5 text-sm text-rose-100"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-200" />
              <span>{activeError}</span>
            </div>
          )}

          {loading ? (
            <div className="py-10 flex flex-col items-center justify-center gap-3">
              <span className="aurora-loader-ring w-8 h-8 rounded-full" aria-hidden="true" />
              <p className="text-sm text-slate-200">Checking your session...</p>
            </div>
          ) : user && !role ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-200">
                Signed in as <span className="font-semibold text-white">{user.email}</span>, but no
                workspace role was found.
              </p>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                icon={<LogOut className="w-4 h-4" />}
                onClick={() => void signOut()}
              >
                Sign out and switch account
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              {activeTab === 'member' ? (
                <div className="aurora-field-enter" style={{ animationDelay: '0.18s' }}>
                  <label
                    htmlFor="memberId"
                    className="block text-sm font-medium text-slate-100 mb-1.5"
                  >
                    Member ID
                  </label>
                  <div className="relative">
                    <IdCard className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                    <input
                      id="memberId"
                      type="text"
                      autoComplete="username"
                      required
                      value={memberId}
                      onChange={(e) => setMemberId(e.target.value.toUpperCase())}
                      placeholder="TC001"
                      className="aurora-input py-2.5 pl-10 pr-4 font-mono uppercase text-sm"
                      disabled={submitting || loginSuccess}
                    />
                  </div>
                </div>
              ) : (
                <div className="aurora-field-enter" style={{ animationDelay: '0.18s' }}>
                  <label
                    htmlFor="email"
                    className="block text-sm font-medium text-slate-100 mb-1.5"
                  >
                    Administrator Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@company.com"
                      className="aurora-input py-2.5 pl-10 pr-4 text-sm"
                      disabled={submitting || loginSuccess}
                    />
                  </div>
                </div>
              )}

              <div className="aurora-field-enter" style={{ animationDelay: '0.26s' }}>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-slate-100"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetError(null)
                      setResetSent(false)
                      setResetOpen(true)
                    }}
                    className="text-xs font-medium text-cyan-200 hover:text-white transition-colors focus-visible:outline-none focus-visible:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="aurora-input py-2.5 pl-10 pr-11 text-sm"
                    disabled={submitting || loginSuccess}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Aurora Sign In Button with Live Auth Loading & Success States */}
              <div className="aurora-field-enter pt-1" style={{ animationDelay: '0.34s' }}>
                <button
                  type="submit"
                  disabled={submitting || loginSuccess}
                  aria-busy={submitting}
                  className={`relative overflow-hidden w-full min-h-[44px] py-2.5 px-5 rounded-full text-sm font-semibold text-white inline-flex items-center justify-center gap-2.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050b1d] disabled:cursor-not-allowed ${
                    loginSuccess
                      ? 'bg-[linear-gradient(125deg,#10b981_0%,#059669_100%)] border border-emerald-200/50 shadow-[0_10px_24px_-6px_rgba(16,185,129,0.55)]'
                      : 'aurora-submit-btn disabled:opacity-80'
                  }`}
                >
                  {submitting && (
                    <span
                      aria-hidden="true"
                      className="aurora-submit-sweep pointer-events-none absolute inset-y-0 w-1/2 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.28),transparent)]"
                    />
                  )}

                  {loginSuccess ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-white animate-success-pop shrink-0" />
                      <span>Signed in</span>
                    </>
                  ) : submitting ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="aurora-loader-ring w-4 h-4 rounded-full shrink-0"
                      />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <span>
                      {activeTab === 'admin' ? 'Sign in as Administrator' : 'Sign in as Member'}
                    </span>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Sign up prompt */}
          <div
            className="aurora-field-enter mt-6 pt-5 border-t border-white/15 text-center space-y-2.5"
            style={{ animationDelay: '0.4s' }}
          >
            <p className="text-xs sm:text-sm text-slate-200">New team member?</p>
            <Link
              to="/signup"
              className="tc-nav-pressable inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 sm:px-5 rounded-full border border-white/25 bg-white/[0.08] hover:bg-white/[0.16] text-xs sm:text-sm font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              Sign Up for Member Account
            </Link>
          </div>

          <p className="mt-5 text-center text-[11px] text-slate-300/85 inline-flex items-center justify-center gap-1.5 w-full">
            <ShieldCheck className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
            Protected by Supabase Authentication &amp; Row-Level Security
          </p>
        </div>
      </main>

      {/* Password Recovery Modal */}
      <Modal
        isOpen={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Password Recovery"
        subtitle="Enter your account email address to receive a password reset link."
        maxWidth="md"
        isSubmitting={resetSubmitting}
        footer={
          resetSent ? (
            <div className="flex justify-end">
              <Button type="button" variant="secondary" onClick={() => setResetOpen(false)}>
                Close
              </Button>
            </div>
          ) : (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="secondary"
                disabled={resetSubmitting}
                onClick={() => setResetOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" form="password-recovery-form" disabled={resetSubmitting}>
                {resetSubmitting ? 'Sending...' : 'Send Reset Link'}
              </Button>
            </div>
          )
        }
      >
        <form id="password-recovery-form" onSubmit={handleResetPassword} className="space-y-4">
          {resetError && (
            <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-300/40 flex items-center gap-2 text-sm text-rose-100">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{resetError}</span>
            </div>
          )}

          {resetSent ? (
            <div className="p-4 rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-sm text-emerald-100 space-y-1">
              <div className="flex items-center gap-2 font-semibold text-white">
                <CheckCircle2 className="w-4 h-4 text-emerald-300" />
                Reset instructions sent!
              </div>
              <p>Check your email inbox for the password recovery link.</p>
            </div>
          ) : (
            <div>
              <label htmlFor="resetEmail" className="block text-sm font-medium text-slate-100 mb-1">
                Account Email
              </label>
              <div className="relative">
                <KeyRound className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
                <input
                  id="resetEmail"
                  type="email"
                  required
                  value={resetEmail}
                  onChange={(e) => setResetEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="input-field pl-10"
                />
              </div>
            </div>
          )}
        </form>
      </Modal>
    </div>
  )
}
