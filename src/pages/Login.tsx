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
  Loader2,
  Lock,
  LogOut,
  Mail,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { fetchLoginAppearance } from '../services/teamconnect'
import { getDashboardPath } from '../types/auth'
import { BrandLogo, Button, LoginDisplayPhotoFrame, Modal } from '../components/ui'
import { SplitReveal } from '../components/animations'

type LoginTab = 'member' | 'admin'

interface LoginLocationState {
  registeredMemberId?: string
  emailConfirmationRequired?: boolean
  teamJoined?: boolean
  teamError?: string | null
  passwordResetSuccess?: boolean
  openResetModal?: boolean
}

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

  if (!loading && user && role) {
    const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
    const destination = fromPath?.pathname ? `${fromPath.pathname}${fromPath.search || ''}` : getDashboardPath(role)
    return <Navigate to={destination} replace />
  }

  function handleTabChange(nextTab: LoginTab) {
    setActiveTab(nextTab)
    setFormError(null)
    setPassword('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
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
        const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
        const destination = fromPath?.pathname ? `${fromPath.pathname}${fromPath.search || ''}` : getDashboardPath(result.role)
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
      const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
      const destination = fromPath?.pathname ? `${fromPath.pathname}${fromPath.search || ''}` : getDashboardPath(result.role)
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
    <div className="min-h-screen liquid-canvas relative overflow-hidden flex flex-col lg:flex-row text-white font-mono tracking-normal">
      {/* Ambient Liquid Glass Light Orbs */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="liquid-orb absolute -top-28 -left-24 w-[32rem] h-[32rem] rounded-full bg-violet-600/40 blur-[115px]" />
        <div
          className="liquid-orb absolute top-[18%] -right-24 w-[30rem] h-[30rem] rounded-full bg-pink-500/35 blur-[115px]"
          style={{ animationDelay: '-4s' }}
        />
        <div
          className="liquid-orb absolute bottom-[-6rem] left-[28%] w-[28rem] h-[28rem] rounded-full bg-cyan-400/28 blur-[110px]"
          style={{ animationDelay: '-8s' }}
        />
      </div>

      {/* Brand Hero Panel */}
      <div className="relative z-10 overflow-hidden glass-navy text-white px-6 py-9 sm:px-10 sm:py-11 lg:w-[48%] lg:min-h-screen lg:px-14 lg:py-14 flex flex-col justify-between gap-10 border-b lg:border-b-0 lg:border-r border-white/20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(236,72,153,0.24),transparent_48%),radial-gradient(circle_at_15%_88%,rgba(34,211,238,0.2),transparent_46%)]"
        />

        <div className="relative z-10">
          <BrandLogo variant="dark" maxSize={64} titleClassName="text-lg sm:text-xl font-semibold tracking-normal text-white" />
        </div>

        <div className="relative z-10 w-full min-w-0 space-y-6 max-w-xl my-auto py-2">
          <h1 className="w-full min-w-0 text-2xl sm:text-3xl lg:text-[2.05rem] xl:text-[2.45rem] font-semibold tracking-normal leading-[1.35] sm:leading-[1.32] xl:leading-[1.28] text-white whitespace-normal break-words">
            Manage teams, projects, and member collaboration in one place.
          </h1>
          <p className="text-sm sm:text-base text-slate-200 leading-[1.7] tracking-normal max-w-lg break-words">
            Members sign in with their chosen Member ID (for example,{' '}
            <span className="font-semibold text-white">TC001</span>), while administrators sign in with their verified admin email.
          </p>

          {displayImageUrl && (
            <LoginDisplayPhotoFrame
              src={displayImageUrl}
              alt="Team Connect workspace showcase"
            />
          )}
        </div>

        <div className="relative z-10 pt-5 border-t border-white/20 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm leading-relaxed tracking-normal text-slate-200">
          <span className="inline-flex items-center gap-2 font-medium text-white">
            <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
            Role-Based Team Portal
          </span>
          <span className="inline-flex items-center gap-2">
            <Users className="w-4 h-4 text-violet-200 shrink-0" />
            Protected by Supabase Authentication &amp; Row-Level Security
          </span>
        </div>
      </div>

      {/* Floating Liquid Glass Login Panel */}
      <div className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-12">
        <div className="w-full max-w-md glass-surface rounded-[30px] p-6 sm:p-8">
          <div className="mb-5">
            <SplitReveal
              as="h2"
              className="text-xl sm:text-2xl font-semibold text-white tracking-normal leading-[1.35] break-words"
              text="Sign in to Team Connect"
            />
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed tracking-normal mt-1.5">
              Choose your portal login method below.
            </p>
          </div>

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
                <span className="font-bold tracking-wide px-2 py-0.5 rounded-lg glass-active-lens text-white">
                  {locationState.registeredMemberId}
                </span>
                . Use this Member ID and your password on the <strong className="text-white">Member Login</strong> tab to sign in.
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

          {/* Liquid Glass Segmented Tab Switcher (Image 3 style) */}
          <div
            role="tablist"
            aria-label="Login role selector"
            className="relative grid grid-cols-2 gap-1.5 p-1.5 glass-tab-bar mb-5"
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
              className={`group relative z-10 tc-nav-pressable flex items-center justify-center gap-2 py-2.5 px-2.5 sm:px-3 rounded-full text-xs sm:text-sm font-medium tracking-normal whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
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
              className={`group relative z-10 tc-nav-pressable flex items-center justify-center gap-2 py-2.5 px-2.5 sm:px-3 rounded-full text-xs sm:text-sm font-medium tracking-normal whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${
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
              <span>Your password has been updated successfully! Please sign in with your new password.</span>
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
            <div className="py-12 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-7 h-7 text-cyan-300 animate-spin" />
              <p className="text-sm text-slate-200">Checking your session...</p>
            </div>
          ) : user && !role ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-200">
                Signed in as <span className="font-semibold text-white">{user.email}</span>, but no workspace role was found.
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
                <div>
                  <label
                    htmlFor="memberId"
                    className="block text-sm font-medium text-slate-100 mb-1.5"
                  >
                    Member ID
                  </label>
                  <div className="relative">
                    <IdCard className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
                    <input
                      id="memberId"
                      type="text"
                      autoComplete="username"
                      required
                      value={memberId}
                      onChange={(e) => setMemberId(e.target.value.toUpperCase())}
                      placeholder="TC001"
                      className="input-field pl-10 uppercase"
                      disabled={submitting}
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label
                    htmlFor="email"
                    className="block text-sm font-medium text-slate-100 mb-1.5"
                  >
                    Administrator Email
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@company.com"
                      className="input-field pl-10"
                      disabled={submitting}
                    />
                  </div>
                </div>
              )}

              <div>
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
                    className="text-xs font-medium text-cyan-200 hover:text-white transition-colors"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="input-field pl-10 pr-11"
                    disabled={submitting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15 transition-colors"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              <Button
                type="submit"
                className="w-full mt-2 text-sm tracking-normal"
                disabled={submitting}
                icon={
                  submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : undefined
                }
              >
                {submitting
                  ? 'Signing in...'
                  : activeTab === 'admin'
                    ? 'Sign in as Administrator'
                    : 'Sign in as Member'}
              </Button>
            </form>
          )}

          {/* Sign up prompt */}
          <div className="mt-6 pt-5 border-t border-white/15 text-center space-y-2.5">
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed tracking-normal">New team member?</p>
            <Link
              to="/signup"
              className="tc-nav-pressable inline-flex items-center justify-center gap-2 w-full py-2.5 px-4 sm:px-5 rounded-full border border-white/30 bg-white/12 hover:bg-white/22 text-xs sm:text-sm font-medium tracking-normal text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.4)] transition-all"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              Sign Up for Member Account
            </Link>
          </div>
        </div>
      </div>

      {/* Password Recovery Modal */}
      <Modal
        isOpen={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Password Recovery"
        subtitle="Enter your account email address to receive a password reset link."
        maxWidth="md"
        isSubmitting={resetSubmitting}
        className="font-mono tracking-normal"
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
