import { useEffect, useState } from 'react'

/**
 * Lightweight top scroll progress indicator for authenticated workspace pages.
 */
export default function ScrollProgressBar() {
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    let rafId = 0
    const updateProgress = () => {
      const doc = document.documentElement
      const scrollTop = window.scrollY || doc.scrollTop
      const scrollHeight = doc.scrollHeight - doc.clientHeight
      if (scrollHeight <= 0) {
        setProgress(0)
        return
      }
      setProgress(Math.min(100, Math.max(0, (scrollTop / scrollHeight) * 100)))
    }

    const onScroll = () => {
      cancelAnimationFrame(rafId)
      rafId = requestAnimationFrame(updateProgress)
    }

    updateProgress()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

  if (progress <= 0.5) return null

  return (
    <div
      aria-hidden="true"
      className="tc-print-hide pointer-events-none fixed top-0 left-0 right-0 z-50 h-[3px] bg-white/5"
    >
      <div
        className="h-full bg-gradient-to-r from-cyan-400 via-violet-400 to-pink-400 transition-[width] duration-75 motion-reduce:transition-none"
        style={{ width: `${progress}%` }}
      />
    </div>
  )
}
