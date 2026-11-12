import { useContext } from 'react'
import { PresenceContext } from '../context/presence-context'

export function usePresence() {
  const ctx = useContext(PresenceContext)
  if (!ctx) {
    return {
      presenceMap: {},
      setInitialPresence: () => {},
      getUserPresence: (
        _userId: string | undefined | null,
        fallbackOnline?: boolean | null,
        fallbackLastSeen?: string | null,
      ) => ({
        is_online: Boolean(fallbackOnline),
        last_seen_at: fallbackLastSeen ?? null,
      }),
    }
  }
  return ctx
}
