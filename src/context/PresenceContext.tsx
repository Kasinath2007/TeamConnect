import {
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import { supabase } from '../lib/supabase'
import { PresenceContext, type UserPresenceState } from './presence-context'

export function PresenceProvider({ children }: { children: ReactNode }) {
  const [presenceMap, setPresenceMap] = useState<Record<string, UserPresenceState>>({})

  const setInitialPresence = useCallback(
    (users: Array<{ id: string; is_online?: boolean | null; last_seen_at?: string | null }>) => {
      setPresenceMap((prev) => {
        const next = { ...prev }
        for (const u of users) {
          if (!next[u.id]) {
            next[u.id] = {
              is_online: Boolean(u.is_online),
              last_seen_at: u.last_seen_at ?? null,
            }
          }
        }
        return next
      })
    },
    [],
  )

  const getUserPresence = useCallback(
    (
      userId: string | undefined | null,
      fallbackOnline?: boolean | null,
      fallbackLastSeen?: string | null,
    ): UserPresenceState => {
      if (userId && presenceMap[userId]) {
        return presenceMap[userId]
      }
      return {
        is_online: Boolean(fallbackOnline),
        last_seen_at: fallbackLastSeen ?? null,
      }
    },
    [presenceMap],
  )

  useEffect(() => {
    const channel = supabase
      .channel('teamconnect-presence-feed')
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
        },
        (payload) => {
          const row = payload.new as {
            id?: string
            is_online?: boolean
            last_seen_at?: string | null
            last_active_at?: string | null
          }
          if (!row?.id) return

          setPresenceMap((prev) => ({
            ...prev,
            [row.id as string]: {
              is_online: Boolean(row.is_online),
              last_seen_at: row.last_active_at || row.last_seen_at || null,
            },
          }))
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [])

  return (
    <PresenceContext.Provider value={{ presenceMap, setInitialPresence, getUserPresence }}>
      {children}
    </PresenceContext.Provider>
  )
}
