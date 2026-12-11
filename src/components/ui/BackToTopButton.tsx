import { useEffect, useState } from 'react'
import { ArrowUp } from 'lucide-react'

/**
 * Accessible floating back-to-top button appearing after scrolling down.
 */
export default function BackToTopButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const onScroll = () => {
      setVisible(window.scrollY > 320)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  if (!visible) return null

  function scrollToTop() {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  return (
    <button
      type="button"
      onClick={scrollToTop}
      aria-label="Back to top"
      title="Back to top"
      className="tc-print-hide fixed bottom-20 md:bottom-6 right-16 md:right-20 z-30 min-h-[42px] min-w-[42px] rounded-full glass-surface hover:bg-white/20 border border-white/25 text-white shadow-lg flex items-center justify-center tc-btn-interactive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
    >
      <ArrowUp className="w-4 h-4 tc-icon-interactive" />
    </button>
  )
}
