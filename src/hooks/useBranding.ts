import { useContext } from 'react'
import { BrandingContext } from '../context/branding-context'

export function useBranding() {
  const ctx = useContext(BrandingContext)
  if (!ctx) {
    throw new Error('useBranding must be used within a BrandingProvider')
  }
  return ctx
}
