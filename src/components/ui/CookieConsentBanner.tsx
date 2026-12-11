import { useEffect, useState } from 'react'
import { Cookie, Settings2, ShieldCheck, X } from 'lucide-react'
import { captureUtmParams, clearStoredUtmParams } from '../../utils/utm'

const CONSENT_STORAGE_KEY = 'tc_cookie_consent'

export interface CookieConsentState {
  essential: true
  preferences: boolean
  updatedAt: string
}

function readCookieConsent(): CookieConsentState | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = localStorage.getItem(CONSENT_STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<CookieConsentState>
    if (typeof parsed.preferences === 'boolean') {
      return {
        essential: true,
        preferences: parsed.preferences,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      }
    }
  } catch {
    // Ignore malformed storage
  }
  return null
}

export default function CookieConsentBanner() {
  const [consent, setConsent] = useState<CookieConsentState | null>(() => readCookieConsent())
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [prefEnabled, setPrefEnabled] = useState(true)

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (consent?.preferences) {
      captureUtmParams(window.location.search, true)
    } else if (consent && !consent.preferences) {
      clearStoredUtmParams()
    }
  }, [consent])

  function saveConsent(preferences: boolean) {
    const next: CookieConsentState = {
      essential: true,
      preferences,
      updatedAt: new Date().toISOString(),
    }
    try {
      localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Ignore storage errors
    }
    setConsent(next)
    setCustomizeOpen(false)
  }

  if (consent) return null

  return (
    <aside
      aria-label="Cookie and privacy preferences"
      className="tc-print-hide fixed bottom-20 md:bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-40 glass-surface rounded-2xl p-4 border border-white/25 shadow-2xl"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2 text-white font-semibold text-sm">
          <Cookie className="w-4 h-4 text-cyan-300 shrink-0" />
          <span>Privacy &amp; Cookie Settings</span>
        </div>
        <button
          type="button"
          onClick={() => saveConsent(false)}
          aria-label="Dismiss with essential cookies only"
          className="p-1 rounded-full text-slate-300 hover:text-white hover:bg-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <p className="mt-2 text-xs text-slate-200 leading-relaxed">
        TeamConnect uses essential storage for secure authentication and session safety. Optional
        preferences remember your theme and non-identifying campaign parameters.
      </p>

      {customizeOpen && (
        <div className="mt-3 p-3 rounded-xl bg-white/[0.06] border border-white/15 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-white font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
              Essential Auth &amp; Security
            </span>
            <span className="text-[11px] text-emerald-300 font-semibold">Always Active</span>
          </div>
          <label className="flex items-center justify-between gap-2 cursor-pointer">
            <span className="text-slate-200">Optional Preferences &amp; UTM</span>
            <input
              type="checkbox"
              checked={prefEnabled}
              onChange={(e) => setPrefEnabled(e.target.checked)}
              className="h-4 w-4 rounded border-white/30 bg-white/10 text-cyan-400 focus:ring-cyan-300"
            />
          </label>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => setCustomizeOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 border border-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          <Settings2 className="w-3.5 h-3.5" />
          {customizeOpen ? 'Hide Options' : 'Customize'}
        </button>
        <button
          type="button"
          onClick={() => saveConsent(false)}
          className="px-3 py-1.5 rounded-full text-xs font-medium text-white bg-white/12 hover:bg-white/20 border border-white/25 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
        >
          Essential Only
        </button>
        <button
          type="button"
          onClick={() => saveConsent(customizeOpen ? prefEnabled : true)}
          className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#051b26] bg-[linear-gradient(180deg,#74f2ec_0%,#34d8d8_100%)] hover:brightness-105 border border-white/60 transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          {customizeOpen ? 'Save Preferences' : 'Accept All'}
        </button>
      </div>
    </aside>
  )
}
