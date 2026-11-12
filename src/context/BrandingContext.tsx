import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { BrandingContext } from './branding-context'
import { fetchWebsiteBranding } from '../services/teamconnect'
import type { WebsiteBrandingSetting } from '../types/database'

const DEFAULT_BRANDING: WebsiteBrandingSetting = {
  logo_url: null,
  logo_path: null,
  logo_size: 40,
  updated_at: null,
}

export function BrandingProvider({ children }: { children: ReactNode }) {
  const [branding, setBranding] = useState<WebsiteBrandingSetting>(DEFAULT_BRANDING)
  const [loading, setLoading] = useState(true)

  const refreshBranding = useCallback(async () => {
    try {
      const next = await fetchWebsiteBranding()
      setBranding(next)
    } catch {
      // Fall back to default TC mark if settings cannot be fetched yet
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshBranding()
  }, [refreshBranding])

  return (
    <BrandingContext.Provider value={{ branding, loading, refreshBranding, setBranding }}>
      {children}
    </BrandingContext.Provider>
  )
}
