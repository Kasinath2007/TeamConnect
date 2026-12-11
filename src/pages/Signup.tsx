import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  ArrowLeft,
  Briefcase,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  IdCard,
  Loader2,
  Lock,
  Mail,
  User,
  UserPlus,
  UsersRound,
} from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { fetchPublicAvailableTeams, fetchWorkspaceCapacity } from '../services/teamconnect'
import { getDashboardPath } from '../types/auth'
import type { PublicTeamOption, WorkspaceCapacityInfo } from '../types/database'
import { Badge, BrandLogo, Button, PasswordStrengthMeter } from '../components/ui'
import AuroraBackground, { type AuroraSceneHandle } from '../components/auth/AuroraBackground'
import { isValidGitHubUrl, isValidLinkedInUrl } from '../utils/validation'

const MEMBER_ID_REGEX = /^TC[0-9]{3}$/

export default function Signup() {
  const { user, role, loading, signUpMember } = useAuth()
  const navigate = useNavigate()
  const auroraRef = useRef<AuroraSceneHandle | null>(null)

  const [memberId, setMemberId] = useState('')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [department, setDepartment] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [githubUrl, setGithubUrl] = useState('')
  const [linkedinUrl, setLinkedinUrl] = useState('')
  const [skillsInput, setSkillsInput] = useState('')
  const [bio, setBio] = useState('')
  const [selectedTeamId, setSelectedTeamId] = useState<string>('')
  const [whatsappOptIn, setWhatsappOptIn] = useState(false)
  const [teams, setTeams] = useState<PublicTeamOption[]>([])
  const [loadingTeams, setLoadingTeams] = useState(true)

  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [signupSuccess, setSignupSuccess] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [registered, setRegistered] = useState<{
    memberId: string
    emailConfirmationRequired: boolean
    teamJoined?: boolean
    teamError?: string | null
  } | null>(null)
  const [workspaceCapacity, setWorkspaceCapacity] = useState<WorkspaceCapacityInfo | null>(null)

  useEffect(() => {
    let active = true
    void Promise.all([
      fetchPublicAvailableTeams(),
      fetchWorkspaceCapacity(),
    ])
      .then(([teamList, cap]) => {
        if (active) {
          setTeams(teamList)
          setWorkspaceCapacity(cap)
        }
      })
      .catch(() => {
        if (active) setTeams([])
      })
      .finally(() => {
        if (active) setLoadingTeams(false)
      })
    return () => {
      active = false
    }
  }, [])

  if (!loading && user && role) {
    return <Navigate to={getDashboardPath(role)} replace />
  }

  function emitInputPulse(el: HTMLElement | null, hue?: 'cyan' | 'violet' | 'emerald' | 'orange') {
    if (!el || !auroraRef.current || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const xRatio = (rect.left + rect.width * (0.25 + Math.random() * 0.5)) / Math.max(window.innerWidth, 1)
    const yRatio = rect.top / Math.max(window.innerHeight, 1)
    auroraRef.current.emitPulse(xRatio, yRatio, hue)
  }

  function handleMemberIdChange(value: string) {
    const cleaned = value.toUpperCase().replace(/[^A-Z0-9]/g, '')
    setMemberId(cleaned.slice(0, 5))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)

    const normalizedMemberId = memberId.trim().toUpperCase()
    const trimmedName = fullName.trim()
    const trimmedEmail = email.trim()
    const trimmedDepartment = department.trim()
    const trimmedJobTitle = jobTitle.trim()
    const trimmedBio = bio.trim()
    const skills = skillsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)

    if (workspaceCapacity?.is_workspace_full) {
      setError('Workspace has reached its maximum capacity of 20 approved members. New registrations are temporarily closed.')
      return
    }

    if (!MEMBER_ID_REGEX.test(normalizedMemberId)) {
      setError('Member ID must be TC followed by exactly three digits (for example, TC001, TC002, TC003).')
      return
    }
    if (trimmedName.length < 2) {
      setError('Full name must be at least 2 characters.')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.')
      return
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    if (!trimmedDepartment || !trimmedJobTitle) {
      setError('Department and job title are required.')
      return
    }
    if (!isValidGitHubUrl(githubUrl)) {
      setError('Please enter a valid GitHub profile URL (e.g., https://github.com/username).')
      return
    }
    if (!isValidLinkedInUrl(linkedinUrl)) {
      setError('Please enter a valid LinkedIn profile URL (e.g., https://www.linkedin.com/in/username).')
      return
    }

    if (selectedTeamId) {
      const chosen = teams.find((t) => t.id === selectedTeamId)
      if (chosen?.is_full) {
        setError(`Team "${chosen.name}" is full (${chosen.max_members}/${chosen.max_members} members). Please choose another team or decide later.`)
        return
      }
    }

    setSubmitting(true)
    const result = await signUpMember({
      memberId: normalizedMemberId,
      fullName: trimmedName,
      email: trimmedEmail,
      password,
      department: trimmedDepartment,
      jobTitle: trimmedJobTitle,
      skills,
      bio: trimmedBio,
      teamId: selectedTeamId || undefined,
      githubUrl: githubUrl.trim(),
      linkedinUrl: linkedinUrl.trim(),
      whatsappOptIn,
    })
    setSubmitting(false)

    if (result.error || !result.memberId) {
      setSignupSuccess(false)
      setError(result.error ?? 'Registration failed. Please try again.')
      return
    }

    const registeredMemberId = result.memberId
    setSignupSuccess(true)
    setTimeout(() => {
      setRegistered({
        memberId: registeredMemberId,
        emailConfirmationRequired: result.emailConfirmationRequired,
        teamJoined: result.teamJoined,
        teamError: result.teamError,
      })
    }, 700)

    setTimeout(() => {
      navigate('/login', {
        replace: true,
        state: {
          registeredMemberId: result.memberId,
          emailConfirmationRequired: result.emailConfirmationRequired,
          teamJoined: result.teamJoined,
          teamError: result.teamError,
        },
      })
    }, 2600)
  }

  return (
    <div className="min-h-[100dvh] w-full relative overflow-x-hidden overflow-y-auto flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8 bg-[#020510] text-white">
      <AuroraBackground ref={auroraRef} />

      <div className="my-auto relative z-10 w-full max-w-2xl">
        <div
          aria-hidden="true"
          className="aurora-card-aura pointer-events-none absolute -inset-5 rounded-[36px]"
        />
        <div className="relative aurora-glass-card rounded-[24px] p-5 sm:p-7">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
              <BrandLogo variant="dark" maxSize={46} showTitle={false} />
              <div>
                <h1 className="aurora-heading-glow text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Member Registration
                </h1>
                <p className="text-xs sm:text-sm text-cyan-200 mt-0.5">
                  Choose your Member ID (e.g., TC001) and create your profile
                </p>
              </div>
            </div>
            <Link
              to="/login"
              className="tc-nav-pressable inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-white/25 bg-white/[0.08] hover:bg-white/[0.16] text-xs sm:text-sm font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              Back to Login
            </Link>
          </div>

        {registered ? (
          <div className="py-6 space-y-5 text-center">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-300/40 text-emerald-200 flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-white">
                Account Created &amp; Approved!
              </h2>
              <p className="text-sm text-slate-200">
                Your Member ID is registered. Use this Member ID and your password on the <strong className="text-white">Member Login</strong> page:
              </p>
              <div className="inline-block px-5 py-2.5 rounded-2xl glass-active-lens text-2xl font-bold tracking-wider text-white">
                {registered.memberId}
              </div>
              <p className="text-xs text-slate-200 max-w-md mx-auto pt-1">
                {registered.emailConfirmationRequired
                  ? 'Please confirm your email via the link sent to your inbox, then sign in right away.'
                  : 'Your account is approved and ready. Redirecting you to the login page...'}
              </p>
              {registered.teamError && (
                <p className="text-xs text-amber-100 bg-amber-500/20 border border-amber-300/40 rounded-2xl p-3 max-w-md mx-auto">
                  {registered.teamError}
                </p>
              )}
            </div>
            <Button
              type="button"
              onClick={() =>
                navigate('/login', {
                  replace: true,
                  state: {
                    registeredMemberId: registered.memberId,
                    emailConfirmationRequired: registered.emailConfirmationRequired,
                    teamJoined: registered.teamJoined,
                    teamError: registered.teamError,
                  },
                })
              }
            >
              Continue to Login
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            {/* Workspace Capacity Status Banner */}
            {workspaceCapacity?.is_workspace_full ? (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-100 text-sm space-y-1"
              >
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-400 animate-ping" />
                  <p className="font-bold text-white">Workspace Full (20/20 Members)</p>
                </div>
                <p className="text-xs text-rose-200">
                  Team Connect has reached its maximum authorized limit of 20 approved members. New member registrations are temporarily closed.
                </p>
              </div>
            ) : workspaceCapacity ? (
              <div className="flex items-center justify-between text-xs text-slate-200 bg-white/[0.08] border border-white/18 rounded-xl px-3.5 py-2">
                <span>
                  Workspace Capacity:{' '}
                  <strong className="text-cyan-300">
                    {workspaceCapacity.approved_members}/20
                  </strong>{' '}
                  members
                </span>
                <span className="font-medium text-emerald-300">
                  {workspaceCapacity.available_workspace_spaces} spot(s) remaining
                </span>
              </div>
            ) : null}

            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-2xl bg-rose-500/20 border border-rose-300/45 flex items-start gap-2.5 text-sm text-rose-100"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-200" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <div className={`aurora-float-field ${memberId.trim().length > 0 ? 'is-filled' : ''}`}>
                <IdCard className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                <input
                  id="customMemberId"
                  type="text"
                  required
                  value={memberId}
                  onChange={(e) => {
                    handleMemberIdChange(e.target.value)
                    emitInputPulse(e.currentTarget, 'cyan')
                  }}
                  placeholder=" "
                  className="aurora-input pl-10 pr-4 font-mono uppercase text-sm"
                  disabled={submitting}
                />
                <label htmlFor="customMemberId" className="aurora-float-label">
                  Member ID (e.g. TC001) *
                </label>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Must be <strong className="text-white">TC</strong> followed by exactly 3 digits (e.g., TC001, TC002, TC003). Cannot be changed by members after registration.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className={`aurora-float-field ${fullName.trim().length > 0 ? 'is-filled' : ''}`}>
                <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                <input
                  id="fullName"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => {
                    setFullName(e.target.value)
                    emitInputPulse(e.currentTarget, 'cyan')
                  }}
                  placeholder=" "
                  className="aurora-input pl-10 pr-4 text-sm"
                  disabled={submitting}
                />
                <label htmlFor="fullName" className="aurora-float-label">
                  Full Name *
                </label>
              </div>

              <div className={`aurora-float-field ${email.trim().length > 0 ? 'is-filled' : ''}`}>
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                <input
                  id="signupEmail"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    emitInputPulse(e.currentTarget, 'emerald')
                  }}
                  placeholder=" "
                  className="aurora-input pl-10 pr-4 text-sm"
                  disabled={submitting}
                />
                <label htmlFor="signupEmail" className="aurora-float-label">
                  Email Address *
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className={`aurora-float-field ${password.length > 0 ? 'is-filled' : ''}`}>
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                  <input
                    id="signupPassword"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      emitInputPulse(e.currentTarget, 'violet')
                      auroraRef.current?.triggerPasswordFlood()
                    }}
                    placeholder=" "
                    className="aurora-input pl-10 pr-11 text-sm"
                    disabled={submitting}
                  />
                  <label htmlFor="signupPassword" className="aurora-float-label">
                    Password (min. 6 chars) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-full text-slate-200 hover:text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <PasswordStrengthMeter password={password} forceDark />
              </div>

              <div>
                <div className={`aurora-float-field ${confirmPassword.length > 0 ? 'is-filled' : ''}`}>
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                  <input
                    id="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder=" "
                    className="aurora-input pl-10 pr-4 text-sm"
                    disabled={submitting}
                  />
                  <label htmlFor="confirmPassword" className="aurora-float-label">
                    Confirm Password *
                  </label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className={`aurora-float-field ${department.trim().length > 0 ? 'is-filled' : ''}`}>
                <Building2 className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                <input
                  id="department"
                  type="text"
                  required
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder=" "
                  className="aurora-input pl-10 pr-4 text-sm"
                  disabled={submitting}
                />
                <label htmlFor="department" className="aurora-float-label">
                  Department *
                </label>
              </div>

              <div className={`aurora-float-field ${jobTitle.trim().length > 0 ? 'is-filled' : ''}`}>
                <Briefcase className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-cyan-200 pointer-events-none" />
                <input
                  id="jobTitle"
                  type="text"
                  required
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder=" "
                  className="aurora-input pl-10 pr-4 text-sm"
                  disabled={submitting}
                />
                <label htmlFor="jobTitle" className="aurora-float-label">
                  Job Title *
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className={`aurora-float-field ${githubUrl.trim().length > 0 ? 'is-filled' : ''}`}>
                <input
                  id="githubUrl"
                  type="url"
                  required
                  value={githubUrl}
                  onChange={(e) => setGithubUrl(e.target.value)}
                  placeholder=" "
                  className="aurora-input px-4 text-sm"
                  disabled={submitting}
                />
                <label htmlFor="githubUrl" className="aurora-float-label aurora-float-label--no-icon">
                  GitHub Profile URL *
                </label>
              </div>

              <div className={`aurora-float-field ${linkedinUrl.trim().length > 0 ? 'is-filled' : ''}`}>
                <input
                  id="linkedinUrl"
                  type="url"
                  required
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                  placeholder=" "
                  className="aurora-input px-4 text-sm"
                  disabled={submitting}
                />
                <label htmlFor="linkedinUrl" className="aurora-float-label aurora-float-label--no-icon">
                  LinkedIn Profile URL *
                </label>
              </div>
            </div>

            {/* Optional Team Selection */}
            <div className="rounded-2xl border border-white/15 bg-[#060d22]/60 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <UsersRound className="w-4 h-4 text-cyan-200" />
                  <span className="text-sm font-semibold text-white">
                    Select Team <span className="font-normal text-slate-300">(Optional)</span>
                  </span>
                </div>
                {selectedTeamId && (
                  <button
                    type="button"
                    onClick={() => setSelectedTeamId('')}
                    className="text-xs font-medium text-cyan-200 hover:text-white"
                  >
                    Clear selection
                  </button>
                )}
              </div>

              {loadingTeams ? (
                <div className="flex items-center gap-2 text-xs text-slate-200 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                  Loading available teams...
                </div>
              ) : teams.length === 0 ? (
                <p className="text-xs text-slate-200">
                  No teams are available yet. You can select a team later from your Member Dashboard.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                  {teams.map((team) => {
                    const isSelected = selectedTeamId === team.id
                    return (
                      <label
                        key={team.id}
                        className={`flex items-start gap-2.5 p-3 rounded-2xl border text-left transition-all ${
                          team.is_full
                            ? 'bg-white/[0.04] border-white/15 opacity-60 cursor-not-allowed'
                            : isSelected
                              ? 'bg-cyan-500/20 border-cyan-300/65 shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)] cursor-pointer'
                              : 'bg-white/[0.06] border-white/18 hover:bg-white/[0.12] cursor-pointer'
                        }`}
                      >
                        <input
                          type="radio"
                          name="teamSelection"
                          value={team.id}
                          checked={isSelected}
                          disabled={team.is_full || submitting}
                          onChange={() => setSelectedTeamId(team.id)}
                          className="mt-1 accent-cyan-400"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-white truncate">
                              {team.name}
                            </span>
                            <Badge
                              variant={
                                team.is_full
                                  ? 'danger'
                                  : team.member_count < 4
                                  ? 'warning'
                                  : 'success'
                              }
                            >
                              {team.member_count}/{team.max_members}
                            </Badge>
                          </div>
                          {team.description && (
                            <p className="text-xs text-slate-200 line-clamp-2">{team.description}</p>
                          )}
                          <p className="text-[11px] font-medium text-cyan-200">
                            {team.is_full
                              ? 'Team Full (5/5)'
                              : team.member_count < 4
                              ? `Under target (${team.member_count}/5 members, min 4 recommended)`
                              : `${team.available_spaces} space${team.available_spaces === 1 ? '' : 's'} available`}
                          </p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              )}
              <p className="text-[11px] text-slate-300">
                If you skip team selection now, you can join an available team later from your Member Dashboard.
              </p>
            </div>

            <div className={`aurora-float-field ${skillsInput.trim().length > 0 ? 'is-filled' : ''}`}>
              <input
                id="skills"
                type="text"
                value={skillsInput}
                onChange={(e) => setSkillsInput(e.target.value)}
                placeholder=" "
                className="aurora-input px-4 text-sm"
                disabled={submitting}
              />
              <label htmlFor="skills" className="aurora-float-label aurora-float-label--no-icon">
                Skills (comma-separated)
              </label>
            </div>

            <div className={`aurora-float-field ${bio.trim().length > 0 ? 'is-filled' : ''}`}>
              <textarea
                id="bio"
                rows={3}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder=" "
                className="aurora-input px-4 pb-2.5 text-sm resize-none"
                disabled={submitting}
              />
              <label htmlFor="bio" className="aurora-float-label aurora-float-label--textarea">
                Biography
              </label>
            </div>

            <div className="p-3.5 rounded-2xl border border-white/15 bg-white/[0.06] space-y-2">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={whatsappOptIn}
                  onChange={(e) => setWhatsappOptIn(e.target.checked)}
                  disabled={submitting}
                  className="mt-1 h-4 w-4 rounded border-white/25 bg-white/10 text-cyan-400 focus:ring-cyan-400 focus:ring-offset-0 cursor-pointer"
                />
                <div className="space-y-0.5">
                  <span className="text-sm font-medium text-slate-100">
                    I agree to receive Team Connect event and meeting notifications on WhatsApp.
                  </span>
                  <p className="text-xs text-slate-300">
                    Optional. You can change this preference anytime in your profile settings. Standard carrier rates may apply.
                  </p>
                </div>
              </label>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row items-center justify-between gap-3">
              <p className="text-xs text-slate-200">
                New registrations receive the Member role and are approved automatically.
              </p>
              <button
                type="submit"
                disabled={submitting || Boolean(workspaceCapacity?.is_workspace_full)}
                aria-busy={submitting}
                className={`tc-liquid-btn relative overflow-hidden w-full sm:w-auto min-h-[44px] py-2.5 px-6 rounded-full text-sm font-semibold text-white inline-flex items-center justify-center gap-2 transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#050b1d] disabled:opacity-60 disabled:cursor-not-allowed ${
                  signupSuccess
                    ? 'bg-[linear-gradient(125deg,#10b981_0%,#059669_100%)] border border-emerald-200/50 shadow-[0_10px_24px_-6px_rgba(16,185,129,0.55)]'
                    : 'aurora-submit-btn'
                }`}
              >
                {submitting && (
                  <span
                    aria-hidden="true"
                    className="aurora-submit-sweep pointer-events-none absolute inset-y-0 w-1/2 bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.28),transparent)]"
                  />
                )}
                {signupSuccess ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Account Created!</span>
                  </>
                ) : submitting ? (
                  <>
                    <span aria-hidden="true" className="aurora-loader-ring w-4 h-4 rounded-full shrink-0" />
                    <span>Creating account...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4 shrink-0" />
                    <span>
                      {workspaceCapacity?.is_workspace_full
                        ? 'Workspace Full (20/20)'
                        : 'Create Member Account'}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
        </div>
      </div>
    </div>
  )
}
