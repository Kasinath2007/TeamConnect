import { useCallback, useLayoutEffect, useRef, useState } from 'react'

export interface SlidingIndicatorRect {
  x: number
  y: number
  width: number
  height: number
  visible: boolean
}

/** Measures the active element inside a relative nav container for spring-sliding highlights. */
export function useSlidingIndicator(activeKey: string, selector = '[aria-current="page"], [aria-selected="true"]') {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [rect, setRect] = useState<SlidingIndicatorRect>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    visible: false,
  })

  const measure = useCallback(() => {
    const container = containerRef.current
    if (!container) return
    const activeEl = container.querySelector<HTMLElement>(selector)
    if (!activeEl) {
      setRect((prev) => (prev.visible ? { ...prev, visible: false } : prev))
      return
    }
    const nextX = activeEl.offsetLeft
    const nextY = activeEl.offsetTop
    const nextW = activeEl.offsetWidth
    const nextH = activeEl.offsetHeight

    setRect((prev) => {
      if (
        prev.visible &&
        prev.x === nextX &&
        prev.y === nextY &&
        prev.width === nextW &&
        prev.height === nextH
      ) {
        return prev
      }
      return { x: nextX, y: nextY, width: nextW, height: nextH, visible: nextW > 0 && nextH > 0 }
    })
  }, [selector])

  useLayoutEffect(() => {
    measure()
    const container = containerRef.current
    if (!container) return

    const observer =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => measure()) : null
    observer?.observe(container)
    window.addEventListener('resize', measure)

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [activeKey, measure])

  return { containerRef, rect }
}
