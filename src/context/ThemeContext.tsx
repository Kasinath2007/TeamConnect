import { createContext, useCallback, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import type { ThemePreference } from '../types/database'

const THEME_STORAGE_KEY = 'tc_theme'

export interface ThemeContextValue {
  theme: ThemePreference
  setTheme: (next: ThemePreference) => void
  toggleTheme: () => void
  syncUserTheme: (userId: string | null, preferred?: ThemePreference | null) => void
}

export const ThemeContext = createContext<ThemeContextValue | undefined>(undefined)

function applyThemeToDom(theme: ThemePreference) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  if (theme === 'dark') {
    root.classList.add('dark')
  } else {
    root.classList.remove('dark')
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // Ignore storage quota errors
  }
}

function getInitialTheme(): ThemePreference {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY)
    if (stored === 'light' || stored === 'dark') return stored
  } catch {
    // Ignore
  }
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.getAttribute('data-theme')
    if (attr === 'light' || attr === 'dark') return attr
  }
  return 'dark'
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(getInitialTheme)
  const [activeUserId, setActiveUserId] = useState<string | null>(null)

  useEffect(() => {
    applyThemeToDom(theme)
  }, [theme])

  const setTheme = useCallback(
    (next: ThemePreference) => {
      setThemeState(next)
      applyThemeToDom(next)
      if (activeUserId) {
        void supabase
          .from('profiles')
          .update({ theme_preference: next, updated_at: new Date().toISOString() })
          .eq('id', activeUserId)
      }
    },
    [activeUserId],
  )

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark')
  }, [setTheme, theme])

  const syncUserTheme = useCallback(
    (userId: string | null, preferred?: ThemePreference | null) => {
      setActiveUserId(userId)
      if (preferred === 'dark' || preferred === 'light') {
        setThemeState(preferred)
        applyThemeToDom(preferred)
      }
    },
    [],
  )

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme, syncUserTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}
