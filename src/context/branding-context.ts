import { createContext } from 'react'
import type { WebsiteBrandingSetting } from '../types/database'

export interface BrandingContextValue {
  branding: WebsiteBrandingSetting
  loading: boolean
  refreshBranding: () => Promise<void>
  setBranding: (next: WebsiteBrandingSetting) => void
}

export const BrandingContext = createContext<BrandingContextValue | undefined>(undefined)
