export type UserRole = 'admin' | 'member'

/** Normalizes a raw role value from `user_roles` into a supported `UserRole`. */
export function parseUserRole(value: unknown): UserRole | null {
  if (typeof value !== 'string') {
    return null
  }

  const normalized = value.trim().toLowerCase()
  if (normalized === 'admin' || normalized === 'member') {
    return normalized
  }

  return null
}

/** Returns the default dashboard path for the given user role. */
export function getDashboardPath(role: UserRole | null): string {
  if (role === 'admin') {
    return '/admin'
  }
  if (role === 'member') {
    return '/member'
  }
  return '/login'
}

/** Extracts a readable display name from a Supabase user object. */
export function getUserDisplayName(email?: string | null, fullName?: unknown): string {
  if (typeof fullName === 'string' && fullName.trim().length > 0) {
    return fullName.trim()
  }
  if (email && email.includes('@')) {
    return email.split('@')[0]
  }
  return 'Team Member'
}
