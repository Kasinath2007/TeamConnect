import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import gsap from 'gsap'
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
import AuroraBackground, { type AuroraSceneHandle } from '../components/auth/AuroraBackground'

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
    refreshProfile,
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
  const auroraRef = useRef<AuroraSceneHandle | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const msgRef = useRef<HTMLDivElement | null>(null)
  const stormTimerRef = useRef<number | null>(null)

  function emitInputPulse(el: HTMLInputElement | null, hue?: 'cyan' | 'violet' | 'emerald' | 'orange') {
    if (!el || !auroraRef.current || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const xRatio = (rect.left + rect.width * (0.25 + Math.random() * 0.5)) / Math.max(window.innerWidth, 1)
    const yRatio = rect.top / Math.max(window.innerHeight, 1)
    auroraRef.current.emitPulse(xRatio, yRatio, hue)
  }

  function handleInputFocus(el: HTMLInputElement | null) {
    if (!el || !auroraRef.current || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const xRatio = (rect.left + rect.width * 0.5) / Math.max(window.innerWidth, 1)
    auroraRef.current.setFocusGlow(true, xRatio)
  }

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

  useEffect(() => {
    const card = cardRef.current
    if (!card || typeof window === 'undefined') return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const ctx = gsap.context(() => {
      gsap.fromTo(
        card,
        { opacity: 0, scaleX: 0.86, scaleY: 0.36, y: 16 },
        {
          opacity: 1,
          scaleX: 1,
          scaleY: 1,
          y: 0,
          duration: 0.9,
          ease: 'power3.out',
          clearProps: 'transform',
        },
      )
      gsap.fromTo(
        '.aurora-stagger',
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 0.52,
          stagger: 0.08,
          delay: 0.16,
          ease: 'power2.out',
          clearProps: 'transform',
        },
      )
    }, cardRef)

    return () => {
      ctx.revert()
      if (stormTimerRef.current !== null) {
        window.clearTimeout(stormTimerRef.current)
      }
    }
  }, [])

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

  function triggerErrorFeedback(message: string) {
    setFormError(message)
    const card = cardRef.current
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (card) {
      card.classList.add('is-storm')
      if (stormTimerRef.current !== null) {
        window.clearTimeout(stormTimerRef.current)
      }
      stormTimerRef.current = window.setTimeout(() => {
        card.classList.remove('is-storm')
      }, 900)
      auroraRef.current?.triggerErrorStorm(card.getBoundingClientRect())

      if (!reduced) {
        gsap.fromTo(
          card,
          { x: 0 },
          {
            duration: 0.4,
            ease: 'none',
            keyframes: [{ x: -6 }, { x: 6 }, { x: -4 }, { x: 4 }, { x: 0 }],
            clearProps: 'transform',
          },
        )
      }
    } else {
      auroraRef.current?.triggerErrorStorm()
    }

    if (!reduced) {
      window.requestAnimationFrame(() => {
        if (msgRef.current) {
          gsap.fromTo(
            msgRef.current,
            { opacity: 0, y: -4 },
            { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' },
          )
        }
      })
    }
  }

  function completeLoginTransition(destination: string) {
    setLoginSuccess(true)
    const card = cardRef.current
    auroraRef.current?.triggerSuccessBurst(card?.getBoundingClientRect())
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || !card) {
      navigate(destination, { replace: true })
      return
    }
    gsap.to(card, {
      opacity: 0,
      scale: 0.92,
      y: -12,
      duration: 0.36,
      ease: 'power2.in',
      onComplete: () => navigate(destination, { replace: true }),
    })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting || loginSuccess) return
    setFormError(null)

    if (activeTab === 'admin') {
      const trimmedEmail = email.trim()
      if (!trimmedEmail || !password) {
        triggerErrorFeedback('Please enter both your administrator email and password.')
        return
      }

      setSubmitting(true)
      auroraRef.current?.setSubmitSurge(true)
      const result = await signInAdmin(trimmedEmail, password)
      setSubmitting(false)
      auroraRef.current?.setSubmitSurge(false)

      if (result.error) {
        triggerErrorFeedback(result.error)
        return
      }

      if (result.role) {
        const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
        const destination = fromPath?.pathname
          ? `${fromPath.pathname}${fromPath.search || ''}`
          : getDashboardPath(result.role)
        completeLoginTransition(destination)
      }
      return
    }

    const normalizedMemberId = memberId.trim().toUpperCase()
    if (!normalizedMemberId || !password) {
      triggerErrorFeedback('Please enter both your Member ID and password.')
      return
    }

    setSubmitting(true)
    auroraRef.current?.setSubmitSurge(true)
    const result = await signInMember(normalizedMemberId, password)
    setSubmitting(false)
    auroraRef.current?.setSubmitSurge(false)

    if (result.error) {
      triggerErrorFeedback(result.error)
      return
    }

    if (result.role) {
      const fromPath = (location.state as { from?: { pathname?: string; search?: string } })?.from
      const destination = fromPath?.pathname
        ? `${fromPath.pathname}${fromPath.search || ''}`
        : getDashboardPath(result.role)
      completeLoginTransition(destination)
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

  function handleCardPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const card = cardRef.current
    if (!card) return
    const rect = card.getBoundingClientRect()
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 100))
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 100))
    card.style.setProperty('--lx', `${xPct.toFixed(1)}%`)
    card.style.setProperty('--ly', `${yPct.toFixed(1)}%`)
  }

  function handleCardPointerLeave() {
    const card = cardRef.current
    if (!card) return
    card.style.setProperty('--lx', '50%')
    card.style.setProperty('--ly', '22%')
  }

  return (
    <div className="min-h-[100dvh] w-full relative overflow-x-hidden overflow-y-auto flex flex-col items-center justify-center px-4 py-3 sm:px-6 sm:py-3 bg-[#020510] text-white">
      <AuroraBackground ref={auroraRef} />

      <main className="relative z-10 w-full max-w-[24.5rem] my-auto">
        {/* Ambient Aurora Reflection Halo around Glass Card */}
        <div
          aria-hidden="true"
          className="aurora-card-aura pointer-events-none absolute -inset-5 rounded-[36px]"
        />
        <div
          ref={cardRef}
          onPointerMove={handleCardPointerMove}
          onPointerLeave={handleCardPointerLeave}
          className="relative aurora-glass-card rounded-[24px] p-3.5 sm:p-4"
        >
          {/* Centered TeamConnect Logo, Brand Name, Welcome Header & Optional Login Display Photo */}
          <div className="flex flex-col items-center text-center mb-2.5">
            <div className="flex justify-center mb-1.5">
              <BrandLogo
                variant="dark"
                layout="stacked"
                sizeOverride={50}
                logoClassName="w-11 h-11 sm:w-[50px] sm:h-[50px]"
                titleClassName="text-base sm:text-lg font-bold tracking-tight text-white"
              />
            </div>

            <p className="text-xs font-medium text-cyan-200 tracking-wide mb-0.5">
              {WELCOME_TEXT}
            </p>

            <h1 className="aurora-heading-glow text-lg sm:text-xl font-semibold tracking-tight leading-tight text-white">
              Sign in to your workspace
            </h1>

            {displayImageUrl && (
              <div className="mt-2 mx-auto w-full max-w-[176px]">
                <LoginDisplayPhotoFrame
                  src={displayImageUrl}
                  alt="Team Connect workspace highlight"
                  compact
                />
              </div>
            )}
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
            className="relative grid grid-cols-2 gap-1.5 p-1 rounded-full bg-white/[0.08] border border-white/15 mb-3"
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
              ref={msgRef}
              role="alert"
              className="aurora-msg mb-5 p-3.5 rounded-2xl bg-rose-500/20 border border-rose-300/45 flex items-start gap-2.5 text-sm text-rose-100"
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
            <div className="space-y-3">
              <p className="text-sm text-slate-200">
                Signed in as <span className="font-semibold text-white">{user.email}</span>.{' '}
                {roleError ?? 'Unable to resolve your workspace role.'}
              </p>
              <div className="flex flex-col sm:flex-row gap-2">
                <Button
                  type="button"
                  variant="primary"
                  className="w-full"
                  onClick={() => void refreshProfile()}
                >
                  Retry Role Check
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="w-full"
                  icon={<LogOut className="w-4 h-4" />}
                  onClick={() => void signOut()}
                >
                  Sign out
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5 pt-1" noValidate>
              {activeTab === 'member' ? (
                <div className="aurora-stagger">
                  <div className={`aurora-float-field ${memberId.trim().length > 0 ? 'is-filled' : ''}`}>
                    <IdCard className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                    <input
                      id="memberId"
                      type="text"
                      autoComplete="username"
                      required
                      value={memberId}
                      onFocus={(e) => handleInputFocus(e.currentTarget)}
                      onBlur={() => auroraRef.current?.setFocusGlow(false)}
                      onChange={(e) => {
                        setMemberId(e.target.value.toUpperCase())
                        emitInputPulse(e.currentTarget, 'cyan')
                      }}
                      placeholder=" "
                      className="aurora-input py-2.5 pl-10 pr-4 font-mono uppercase text-sm"
                      disabled={submitting || loginSuccess}
                    />
                    <label htmlFor="memberId" className="aurora-float-label">
                      Member ID (e.g. TC001)
                    </label>
                  </div>
                </div>
              ) : (
                <div className="aurora-stagger">
                  <div className={`aurora-float-field ${email.trim().length > 0 ? 'is-filled' : ''}`}>
                    <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      required
                      value={email}
                      onFocus={(e) => handleInputFocus(e.currentTarget)}
                      onBlur={() => auroraRef.current?.setFocusGlow(false)}
                      onChange={(e) => {
                        setEmail(e.target.value)
                        emitInputPulse(e.currentTarget, 'emerald')
                      }}
                      placeholder=" "
                      className="aurora-input py-2.5 pl-10 pr-4 text-sm"
                      disabled={submitting || loginSuccess}
                    />
                    <label htmlFor="email" className="aurora-float-label">
                      Administrator Email
                    </label>
                  </div>
                </div>
              )}

              <div className="aurora-stagger space-y-1.5">
                <div className={`aurora-float-field ${password.length > 0 ? 'is-filled' : ''}`}>
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onFocus={(e) => handleInputFocus(e.currentTarget)}
                    onBlur={() => auroraRef.current?.setFocusGlow(false)}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      emitInputPulse(e.currentTarget, 'violet')
                      auroraRef.current?.triggerPasswordFlood()
                    }}
                    placeholder=" "
                    className="aurora-input py-2.5 pl-10 pr-11 text-sm"
                    disabled={submitting || loginSuccess}
                  />
                  <label htmlFor="password" className="aurora-float-label">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="flex justify-end px-1">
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
              </div>

              {/* Aurora Sign In Button with Live Auth Loading & Success States */}
              <div className="aurora-stagger pt-1">
                <button
                  type="submit"
                  disabled={submitting || loginSuccess}
                  aria-busy={submitting}
                  onMouseEnter={() => auroraRef.current?.setHoverBoost(true)}
                  onMouseLeave={() => auroraRef.current?.setHoverBoost(false)}
                  className={`tc-liquid-btn relative overflow-hidden w-full min-h-[44px] py-2.5 px-5 rounded-full text-sm font-semibold text-white inline-flex items-center justify-center gap-2.5 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050b1d] disabled:cursor-not-allowed ${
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
          <div className="mt-3 pt-2.5 border-t border-white/15 text-center space-y-1.5">
            <p className="text-xs text-slate-200">New team member?</p>
            <Link
              to="/signup"
              className="tc-nav-pressable inline-flex items-center justify-center gap-2 w-full py-2 px-4 sm:px-5 rounded-full border border-white/25 bg-white/[0.08] hover:bg-white/[0.16] text-xs sm:text-sm font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              Sign Up for Member Account
            </Link>
          </div>

          <p className="mt-2.5 text-center text-[11px] text-slate-300/85 inline-flex items-center justify-center gap-1.5 w-full">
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
