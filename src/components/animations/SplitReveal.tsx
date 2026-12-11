import React, { useEffect, useRef, useState } from 'react'

export interface SplitRevealProps {
  text?: string
  children?: React.ReactNode
  as?: 'h1' | 'h2' | 'h3' | 'h4' | 'p' | 'span' | 'div'
  className?: string
  delay?: number
  stagger?: number
  threshold?: number
}

/**
 * 1. TEXT ANIMATION: Split Reveal
 * Splits text into masked words that reveal smoothly with a fluid spring curve.
 * Animates only once when entering view and does NOT re-trigger on component re-renders.
 * Fully accessible and respects prefers-reduced-motion.
 */
export default function SplitReveal({
  text,
  children,
  as: Component = 'h1',
  className = '',
  delay = 0.05,
  stagger = 0.04,
  threshold = 0.15,
}: SplitRevealProps) {
  const containerRef = useRef<HTMLElement>(null)
  const [isVisible, setIsVisible] = useState(false)
  const hasAnimatedRef = useRef(false)

  // Extract raw text
  const rawText = text ?? (typeof children === 'string' ? children : '')

  useEffect(() => {
    if (hasAnimatedRef.current) return

    // If user prefers reduced motion, reveal immediately
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setIsVisible(true)
      hasAnimatedRef.current = true
      return
    }

    const element = containerRef.current
    if (!element) return

    const rect = element.getBoundingClientRect()
    if (rect.top < window.innerHeight && rect.bottom > 0) {
      hasAnimatedRef.current = true
      setIsVisible(true)
      return
    }

    const fallbackTimer = window.setTimeout(() => {
      if (!hasAnimatedRef.current) {
        hasAnimatedRef.current = true
        setIsVisible(true)
      }
    }, 350)

    const observer = new IntersectionObserver(
      (entries) => {
        const [entry] = entries
        if (entry.isIntersecting && !hasAnimatedRef.current) {
          hasAnimatedRef.current = true
          setIsVisible(true)
          window.clearTimeout(fallbackTimer)
          observer.disconnect()
        }
      },
      { threshold }
    )

    observer.observe(element)

    return () => {
      window.clearTimeout(fallbackTimer)
      observer.disconnect()
    }
  }, [threshold])

  const Tag = Component as React.ElementType

  if (!rawText) {
    return (
      <Tag ref={containerRef as React.Ref<never>} className={className}>
        {children}
      </Tag>
    )
  }

  const words = rawText.split(' ')

  return (
    <Tag
      ref={containerRef as React.Ref<never>}
      className={className}
      aria-label={rawText}
    >
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`} className="tc-split-reveal-line" aria-hidden="true">
          <span
            className="tc-split-reveal-word"
            style={{
              transform: isVisible ? 'translate3d(0, 0, 0)' : 'translate3d(0, 115%, 0)',
              opacity: isVisible ? 1 : 0,
              transitionDelay: `${delay + idx * stagger}s`,
            }}
          >
            {word}
          </span>
        </span>
      ))}
    </Tag>
  )
}
