const UTM_STORAGE_KEY = 'tc_utm_campaign'
const ALLOWED_UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const

export type UtmParams = Partial<Record<(typeof ALLOWED_UTM_KEYS)[number], string>>

function sanitizeUtmValue(raw: string): string | null {
  const trimmed = raw.trim().slice(0, 64)
  if (!trimmed) return null
  // Reject values that look like emails, phone numbers, or JWT/bearer tokens
  if (trimmed.includes('@') || /\d{7,}/.test(trimmed) || trimmed.startsWith('eyJ')) {
    return null
  }
  return trimmed.replace(/[^a-zA-Z0-9._-]/g, '') || null
}

export function captureUtmParams(search: string, allowAnalytics: boolean): UtmParams | null {
  if (!allowAnalytics || typeof window === 'undefined') return null
  const params = new URLSearchParams(search)
  const collected: UtmParams = {}
  let hasAny = false

  for (const key of ALLOWED_UTM_KEYS) {
    const val = params.get(key)
    if (val) {
      const clean = sanitizeUtmValue(val)
      if (clean) {
        collected[key] = clean
        hasAny = true
      }
    }
  }

  if (!hasAny) return null
  try {
    sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(collected))
  } catch {
    // Ignore storage errors
  }
  return collected
}

export function getStoredUtmParams(): UtmParams | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = sessionStorage.getItem(UTM_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as UtmParams) : null
  } catch {
    return null
  }
}

export function clearStoredUtmParams(): void {
  if (typeof window === 'undefined') return
  try {
    sessionStorage.removeItem(UTM_STORAGE_KEY)
  } catch {
    // Ignore
  }
}
