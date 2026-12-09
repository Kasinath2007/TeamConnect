import React, { useEffect, useRef, useState } from 'react'

export interface LayeredParallaxProps {
  children?: React.ReactNode
  backgroundLayer?: React.ReactNode
  midgroundLayer?: React.ReactNode
  foregroundLayer?: React.ReactNode
  className?: string
  speedBg?: number
  speedMid?: number
  maxOffset?: number
}

/**
 * 3. SCROLL EFFECT: Layered Parallax
 * Creates subtle depth by animating background, midground, and foreground layers
 * at different rates during scrolling.
 * GPU-accelerated via translate3d, throttled via requestAnimationFrame.
 * Automatically disables on mobile screens and respects prefers-reduced-motion.
 */
export default function LayeredParallax({
  children,
  backgroundLayer,
  midgroundLayer,
  foregroundLayer,
  className = '',
  speedBg = -0.12,
  speedMid = -0.05,
  maxOffset = 36,
}: LayeredParallaxProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [offsetY, setOffsetY] = useState(0)
  const [isDisabled, setIsDisabled] = useState(false)
  const rafIdRef = useRef<number | null>(null)

  useEffect(() => {
    // Check reduced motion or narrow screen (mobile)
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const checkDisabled = () => {
      const isMobile = window.innerWidth < 768
      setIsDisabled(mediaQuery.matches || isMobile)
    }

    checkDisabled()
    window.addEventListener('resize', checkDisabled)

    if (isDisabled) {
      return () => {
        window.removeEventListener('resize', checkDisabled)
      }
    }

    const handleScroll = () => {
      if (rafIdRef.current) return

      rafIdRef.current = requestAnimationFrame(() => {
        rafIdRef.current = null
        const el = containerRef.current
        if (!el) return

        const rect = el.getBoundingClientRect()
        const windowHeight = window.innerHeight

        // Only calculate if within or near viewport
        if (rect.top <= windowHeight && rect.bottom >= 0) {
          const relativeCenter = rect.top + rect.height / 2 - windowHeight / 2
          setOffsetY(relativeCenter)
        }
      })
    }

    window.addEventListener('scroll', handleScroll, { passive: true })
    handleScroll()

    return () => {
      window.removeEventListener('resize', checkDisabled)
      window.removeEventListener('scroll', handleScroll)
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current)
      }
    }
  }, [isDisabled])

  const bgTranslate = isDisabled
    ? 0
    : Math.max(-maxOffset, Math.min(maxOffset, offsetY * speedBg))
  const midTranslate = isDisabled
    ? 0
    : Math.max(-maxOffset * 0.6, Math.min(maxOffset * 0.6, offsetY * speedMid))

  return (
    <div ref={containerRef} className={`relative overflow-hidden ${className}`}>
      {/* Background Parallax Layer */}
      {backgroundLayer && (
        <div
          className="tc-parallax-layer absolute inset-0 pointer-events-none z-0"
          style={{
            transform: `translate3d(0, ${bgTranslate.toFixed(2)}px, 0)`,
          }}
          aria-hidden="true"
        >
          {backgroundLayer}
        </div>
      )}

      {/* Midground Parallax Layer */}
      {midgroundLayer && (
        <div
          className="tc-parallax-layer relative z-10 pointer-events-none"
          style={{
            transform: `translate3d(0, ${midTranslate.toFixed(2)}px, 0)`,
          }}
          aria-hidden="true"
        >
          {midgroundLayer}
        </div>
      )}

      {/* Foreground Layer (Natural flow / Unmodified) */}
      <div className="relative z-20">
        {foregroundLayer || children}
      </div>
    </div>
  )
}
