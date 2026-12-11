import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import {
  AuthContext,
  type MemberSignupPayload,
  type MemberSignupResult,
  type SignInResult,
} from './auth-context'
import { parseUserRole, type UserRole } from '../types/auth'
import { useTheme } from '../hooks/useTheme'
import { resolveAvatarMap } from '../services/teamconnect'
import type { Profile } from '../types/database'

interface AccountContextLookup {
  role: UserRole | null
  profile: Profile | null
  avatarUrl: string | null
  error: string | null
}

async function resolveSingleAvatar(rawAvatar: string | null): Promise<string | null> {
  if (!rawAvatar) return null
  if (rawAvatar.startsWith('http://') || rawAvatar.startsWith('https://')) {
    return rawAvatar
  }
  try {
    const map = await resolveAvatarMap([rawAvatar])
    return map.get(rawAvatar) ?? null
  } catch {
    return null
  }
}

const inFlightRoleAndProfile = new Map<string, Promise<AccountContextLookup>>()

async function fetchRoleAndProfile(userId: string): Promise<AccountContextLookup> {
  const existing = inFlightRoleAndProfile.get(userId)
  if (existing) {
    return existing
  }

  const promise = (async () => {
    try {
      const [roleRes, profileRes] = await Promise.all([
        supabase.from('user_roles').select('role').eq('user_id', userId).maybeSingle(),
        supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
      ])

      if (roleRes.error) {
        const errCode = roleRes.error.code ?? ''
        const errMsg = (roleRes.error.message ?? '').toLowerCase()
        const isRlsOrAuthError =
          errCode === '42501' ||
          errCode === 'PGRST301' ||
          errMsg.includes('permission denied') ||
          errMsg.includes('row-level security') ||
          errMsg.includes('jwt') ||
          errMsg.includes('unauthorized')
        const isNetworkError =
          errMsg.includes('fetch') ||
          errMsg.includes('network') ||
          errMsg.includes('timeout')

        return {
          role: null,
          profile: null,
          avatarUrl: null,
          error: isRlsOrAuthError
            ? 'Role lookup was blocked by permissions/RLS (user_roles). Please sign out and sign in again, or contact an administrator.'
            : isNetworkError
            ? 'Network error while verifying your workspace role. Please check your connection and retry.'
            : `Database error while reading your workspace role (${errCode || 'query failed'}). Please try again.`,
        }
      }

      if (!roleRes.data) {
        return {
          role: null,
          profile: null,
          avatarUrl: null,
          error: 'Signed in, but zero role rows were returned for this account in user_roles. Please contact an administrator.',
        }
      }

      const parsedRole = parseUserRole(roleRes.data.role)
      if (!parsedRole) {
        return {
          role: null,
          profile: null,
          avatarUrl: null,
          error: 'An unrecognized workspace role is assigned to this account. Please contact an administrator.',
        }
      }

      const profileData = profileRes.data
        ? {
            ...(profileRes.data as Profile),
            skills: Array.isArray(profileRes.data.skills) ? profileRes.data.skills : [],
          }
        : null

      const avatarUrl = profileData?.avatar_url
        ? await Promise.race([
            resolveSingleAvatar(profileData.avatar_url),
            new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 350)),
          ])
        : null

      return {
        role: parsedRole,
        profile: profileData,
        avatarUrl,
        error: null,
      }
    } catch {
      return {
        role: null,
        profile: null,
        avatarUrl: null,
        error: 'Network or connection error while loading your workspace role. Please retry.',
      }
    } finally {
      inFlightRoleAndProfile.delete(userId)
    }
  })()

  inFlightRoleAndProfile.set(userId, promise)
  return promise
}

async function callEdgeFunction<T>(
  functionName: string,
  payload: unknown,
): Promise<{ data: T | null; error: string | null }> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
  const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

  const response = await fetch(`${supabaseUrl}/functions/v1/${functionName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: publishableKey,
      Authorization: `Bearer ${publishableKey}`,
    },
    body: JSON.stringify(payload),
  })

  let parsed: Record<string, unknown> | null = null
  try {
    parsed = (await response.json()) as Record<string, unknown>
  } catch {
    parsed = null
  }

  if (!response.ok) {
    const message =
      typeof parsed?.error === 'string' ? parsed.error : 'Request failed. Please try again.'
    return { data: null, error: message }
  }

  return { data: parsed as T, error: null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { syncUserTheme } = useTheme()
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [role, setRole] = useState<UserRole | null>(null)
  const [roleError, setRoleError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const activeUserIdRef = useRef<string | null>(null)
  const isSigningInRef = useRef(false)

  const syncAccountForSession = useCallback(async (nextSession: Session | null) => {
    const nextUserId = nextSession?.user?.id ?? null

    if (!nextSession || !nextUserId) {
      activeUserIdRef.current = null
      syncUserTheme(null, null)
      setSession(null)
      setProfile(null)
      setAvatarUrl(null)
      setRole(null)
      setRoleError(null)
      setLoading(false)
      return
    }

    activeUserIdRef.current = nextUserId
    setSession(nextSession)

    const result = await fetchRoleAndProfile(nextUserId)
    if (activeUserIdRef.current !== nextUserId) {
      return
    }

    setRole(result.role)
    setProfile(result.profile)
    setAvatarUrl(result.avatarUrl)
    setRoleError(result.error)
    syncUserTheme(nextUserId, result.profile?.theme_preference ?? null)
    setLoading(false)
  }, [syncUserTheme])

  const refreshProfile = useCallback(async () => {
    const userId = session?.user?.id
    if (!userId) return
    const result = await fetchRoleAndProfile(userId)
    if (activeUserIdRef.current === userId) {
      setRole(result.role)
      setProfile(result.profile)
      setAvatarUrl(result.avatarUrl)
      setRoleError(result.error)
    }
  }, [session?.user?.id])

  useEffect(() => {
    let mounted = true

    async function initializeAuth() {
      const { data, error } = await supabase.auth.getSession()
      if (!mounted) return

      if (error) {
        activeUserIdRef.current = null
        setSession(null)
        setProfile(null)
        setAvatarUrl(null)
        setRole(null)
        setRoleError(null)
        setLoading(false)
        return
      }

      await syncAccountForSession(data.session)
    }

    void initializeAuth()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return

      if (event === 'SIGNED_OUT' || !nextSession) {
        activeUserIdRef.current = null
        setSession(null)
        setProfile(null)
        setAvatarUrl(null)
        setRole(null)
        setRoleError(null)
        setLoading(false)
        return
      }

      if (event === 'PASSWORD_RECOVERY') {
        activeUserIdRef.current = nextSession.user.id
        setSession(nextSession)
        setLoading(false)
        return
      }

      if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        setSession(nextSession)
        return
      }

      if (event === 'SIGNED_IN') {
        const nextUserId = nextSession.user.id
        if (activeUserIdRef.current === nextUserId || isSigningInRef.current) {
          activeUserIdRef.current = nextUserId
          setSession(nextSession)
          return
        }
        setLoading(true)
        setTimeout(() => {
          if (mounted) {
            void syncAccountForSession(nextSession)
          }
        }, 0)
      }
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [syncAccountForSession])

  const signInAdmin = useCallback(
    async (email: string, password: string): Promise<SignInResult> => {
      isSigningInRef.current = true
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        })

        if (error || !data.user || !data.session) {
          return {
            role: null,
            error: error?.message ?? 'Invalid email or password.',
          }
        }

        const accountResult = await fetchRoleAndProfile(data.user.id)
        if (accountResult.role !== 'admin') {
          await supabase.auth.signOut()
          activeUserIdRef.current = null
          setSession(null)
          setProfile(null)
          setAvatarUrl(null)
          setRole(null)
          setRoleError(null)
          setLoading(false)

          return {
            role: null,
            error:
              accountResult.error ??
              'Only authorized administrators can sign in here. Please use Member Login.',
          }
        }

        activeUserIdRef.current = data.user.id
        setSession(data.session)
        setRole(accountResult.role)
        setProfile(accountResult.profile)
        setAvatarUrl(accountResult.avatarUrl)
        setRoleError(null)
        setLoading(false)

        // Record verified admin login in background (non-blocking for instant responsiveness)
        const accessToken = data.session.access_token
        void (async () => {
          try {
            const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
            const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
            const res = await fetch(`${supabaseUrl}/functions/v1/record-login`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                apikey: publishableKey,
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify({ loginMethod: 'admin_email' }),
            })
            if (!res.ok) {
              await supabase.rpc('record_login_event', { p_login_method: 'admin_email' })
            }
          } catch {
            try {
              await supabase.rpc('record_login_event', { p_login_method: 'admin_email' })
            } catch {
              // Non-fatal: login itself succeeded
            }
          }
        })()

        return { role: 'admin', error: null }
      } finally {
        isSigningInRef.current = false
      }
    },
    [],
  )

  const signInMember = useCallback(
    async (memberId: string, password: string): Promise<SignInResult> => {
      isSigningInRef.current = true
      try {
        const { data, error } = await callEdgeFunction<{
          session?: { access_token: string; refresh_token: string }
        }>('member-login', {
          memberId: memberId.trim().toUpperCase(),
          password,
        })

        if (error || !data?.session?.access_token || !data?.session?.refresh_token) {
          return {
            role: null,
            error: error ?? 'Invalid Member ID or password.',
          }
        }

        const { data: sessionData, error: setSessionError } = await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        })

        if (setSessionError || !sessionData.session || !sessionData.user) {
          return {
            role: null,
            error: setSessionError?.message ?? 'Unable to establish session.',
          }
        }

        const accountResult = await fetchRoleAndProfile(sessionData.user.id)
        activeUserIdRef.current = sessionData.user.id
        setSession(sessionData.session)
        setRole(accountResult.role)
        setProfile(accountResult.profile)
        setAvatarUrl(accountResult.avatarUrl)
        setRoleError(accountResult.error)
        setLoading(false)

        return {
          role: accountResult.role,
          error: accountResult.error,
        }
      } finally {
        isSigningInRef.current = false
      }
    },
    [],
  )

  const signUpMember = useCallback(
    async (payload: MemberSignupPayload): Promise<MemberSignupResult> => {
      const { data, error } = await callEdgeFunction<{
        memberId?: string
        emailConfirmationRequired?: boolean
        teamJoined?: boolean
        teamError?: string | null
      }>('member-signup', payload)

      if (error || !data?.memberId) {
        return {
          memberId: null,
          emailConfirmationRequired: false,
          error: error ?? 'Unable to create your account.',
        }
      }

      return {
        memberId: data.memberId,
        emailConfirmationRequired: Boolean(data.emailConfirmationRequired),
        teamJoined: Boolean(data.teamJoined),
        teamError: data.teamError ?? null,
        error: null,
      }
    },
    [],
  )

  const requestPasswordReset = useCallback(async (email: string) => {
    const isLocalhost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    const redirectTo = isLocalhost
      ? `${window.location.origin}/reset-password`
      : 'https://team-connect-swart.vercel.app/reset-password'
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    })
    return { error: error ? error.message : null }
  }, [])

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (!error) {
      try {
        await supabase.rpc('complete_required_password_change')
      } catch {
        // Non-fatal flag reset
      }
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              must_change_password: false,
              password_reset_required_at: null,
            }
          : prev,
      )
      try {
        await supabase.rpc('log_password_changed')
      } catch {
        // Non-fatal audit logging failure
      }
    }
    return { error: error ? error.message : null }
  }, [])

  useEffect(() => {
    const userId = session?.user?.id
    if (!userId) return

    let inFlight = false
    let lastActivityTime = Date.now()

    const onUserActivity = () => {
      lastActivityTime = Date.now()
    }

    const activityEvents = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll']
    activityEvents.forEach((ev) => window.addEventListener(ev, onUserActivity, { passive: true }))

    const sendHeartbeat = async (online: boolean) => {
      if (inFlight) return
      inFlight = true
      try {
        await supabase.rpc('heartbeat_presence', { p_online: online })
      } catch {
        // Non-fatal presence ping
      } finally {
        inFlight = false
      }
    }

    // Immediate initial heartbeat on sign-in
    void sendHeartbeat(true)

    // Heartbeat every 30 seconds while tab is active and visible
    const intervalId = window.setInterval(() => {
      const isVisible = document.visibilityState === 'visible'
      const isRecentlyActive = Date.now() - lastActivityTime < 5 * 60 * 1000
      if (isVisible && isRecentlyActive) {
        void sendHeartbeat(true)
      }
    }, 30_000)

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        lastActivityTime = Date.now()
        void sendHeartbeat(true)
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)

    return () => {
      window.clearInterval(intervalId)
      activityEvents.forEach((ev) => window.removeEventListener(ev, onUserActivity))
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [session?.user?.id])

  const signOut = useCallback(async () => {
    try {
      await supabase.rpc('heartbeat_presence', { p_online: false })
    } catch {
      // Best-effort offline status before sign out
    }
    await supabase.auth.signOut()
    activeUserIdRef.current = null
    syncUserTheme(null, null)
    setSession(null)
    setProfile(null)
    setAvatarUrl(null)
    setRole(null)
    setRoleError(null)
    setLoading(false)
  }, [syncUserTheme])

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        avatarUrl,
        role,
        loading,
        roleError,
        refreshProfile,
        signInAdmin,
        signInMember,
        signUpMember,
        requestPasswordReset,
        updatePassword,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
