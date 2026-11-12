import { createContext } from 'react'

export interface UserPresenceState {
  is_online: boolean
  last_seen_at: string | null
}

export interface PresenceContextValue {
  presenceMap: Record<string, UserPresenceState>
  setInitialPresence: (users: Array<{ id: string; is_online?: boolean | null; last_seen_at?: string | null }>) => void
  getUserPresence: (
    userId: string | undefined | null,
    fallbackOnline?: boolean | null,
    fallbackLastSeen?: string | null,
  ) => UserPresenceState
}

export const PresenceContext = createContext<PresenceContextValue | null>(null)
