import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import gsap from 'gsap'

export interface AuroraSceneHandle {
  emitPulse: (xRatio?: number, yRatio?: number, hue?: 'cyan' | 'violet' | 'emerald' | 'orange') => void
  triggerPasswordFlood: () => void
  setFocusGlow: (active: boolean, xRatio?: number) => void
  setHoverBoost: (active: boolean) => void
  setSubmitSurge: (active: boolean) => void
  triggerErrorStorm: (rect?: DOMRect) => void
  triggerSuccessBurst: (rect?: DOMRect) => void
}

interface PulseParticle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  alpha: number
  hue: string
  trail: Array<{ x: number; y: number }>
}

interface AmbientParticle {
  x: number
  y: number
  r: number
  vy: number
  alpha: number
  phase: number
}

interface Star {
  x: number
  y: number
  r: number
  phase: number
  speed: number
}

const PULSE_COLORS: Record<'cyan' | 'violet' | 'emerald' | 'orange', string> = {
  cyan: '92, 238, 255',
  violet: '196, 140, 255',
  emerald: '72, 245, 198',
  orange: '255, 174, 102',
}

// Irregular sharp alpine mountain ridge profile (x: 0..1, yOffset from shoreline: 0..1)
const MOUNTAIN_PEAKS: Array<[number, number]> = [
  [0.0, 0.28],
  [0.055, 0.56],
  [0.105, 0.36],
  [0.165, 0.78],
  [0.225, 0.44],
  [0.28, 0.64],
  [0.34, 0.34],
  [0.405, 0.88],
  [0.465, 0.48],
  [0.525, 0.72],
  [0.585, 0.38],
  [0.645, 0.94],
  [0.71, 0.46],
  [0.77, 0.74],
  [0.835, 0.42],
  [0.895, 0.68],
  [0.95, 0.36],
  [1.0, 0.24],
]

/**
 * Interactive Aurora Borealis + Central Snowy Mountains + Reflective Frozen Lake.
 * Matches the MP4 reference:
 * - Organic flowing Aurora curtains (turquoise, cyan, emerald, blue, violet, purple, pink, warm orange)
 * - No repetitive vertical bars
 * - Central horizontal jagged snowy mountains + vertically inverted mountain & rippled aurora reflection on frozen lake
 * - Keystroke glowing pulses travelling upward, focus/hover/submit light responses, error storm & success flood
 */
const AuroraBackground = forwardRef<AuroraSceneHandle>(function AuroraBackground(_, ref) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const pulsesRef = useRef<PulseParticle[]>([])
  const fxRef = useRef({
    storm: 0,
    flood: 0,
    hover: 0,
    surge: 0,
    skyBoost: 0,
  })
  const stateRef = useRef({
    focusActive: false,
    focusX: 0.5,
    reducedMotion: false,
    width: 1280,
    height: 800,
  })

  useImperativeHandle(ref, () => ({
    emitPulse(xRatio = 0.5, yRatio = 0.54, hue) {
      if (stateRef.current.reducedMotion) return
      const { width, height } = stateRef.current
      const keys: Array<'cyan' | 'violet' | 'emerald' | 'orange'> = ['cyan', 'emerald', 'violet', 'orange']
      const chosenKey = hue ?? keys[Math.floor(Math.random() * (Math.random() < 0.16 ? 4 : 3))]
      const rgb = PULSE_COLORS[chosenKey]
      const startX = Math.max(0.12, Math.min(0.88, xRatio)) * width + (Math.random() - 0.5) * 28
      const startY = Math.max(0.25, Math.min(0.82, yRatio)) * height

      pulsesRef.current.push({
        x: startX,
        y: startY,
        vx: (Math.random() - 0.5) * 0.38,
        vy: -(3.0 + Math.random() * 1.8),
        radius: 2.5 + Math.random() * 1.5,
        alpha: 0.96,
        hue: rgb,
        trail: [],
      })

      if (pulsesRef.current.length > 56) {
        pulsesRef.current.splice(0, pulsesRef.current.length - 56)
      }

      gsap
        .timeline({ overwrite: 'auto' })
        .to(fxRef.current, { skyBoost: Math.min(0.55, fxRef.current.skyBoost + 0.14), duration: 0.16, ease: 'power1.out' })
        .to(fxRef.current, { skyBoost: 0, duration: 0.8, ease: 'power2.out' })
    },
    triggerPasswordFlood() {
      if (stateRef.current.reducedMotion) return
      gsap
        .timeline({ overwrite: 'auto' })
        .to(fxRef.current, { flood: 0.36, skyBoost: 0.34, duration: 0.18, ease: 'power2.out' })
        .to(fxRef.current, { flood: 0, skyBoost: 0, duration: 0.95, ease: 'power2.out' })
    },
    setFocusGlow(active, xRatio = 0.5) {
      stateRef.current.focusActive = active
      stateRef.current.focusX = xRatio
    },
    setHoverBoost(active) {
      if (stateRef.current.reducedMotion) {
        fxRef.current.hover = 0
        return
      }
      gsap.to(fxRef.current, {
        hover: active ? 1 : 0,
        duration: 0.32,
        ease: 'power2.out',
        overwrite: 'auto',
      })
    },
    setSubmitSurge(active) {
      if (stateRef.current.reducedMotion) {
        fxRef.current.surge = 0
        return
      }
      gsap.to(fxRef.current, {
        surge: active ? 1 : 0,
        duration: 0.25,
        ease: 'power2.out',
        overwrite: 'auto',
      })
    },
    triggerErrorStorm(rect) {
      if (stateRef.current.reducedMotion) return
      const { width, height } = stateRef.current
      const originX = rect ? rect.left + rect.width * 0.5 : width * 0.5
      const originY = rect ? rect.top + 12 : height * 0.45

      gsap
        .timeline({ overwrite: 'auto' })
        .to(fxRef.current, { storm: 0.68, duration: 0.18, ease: 'power2.out' })
        .to(fxRef.current, { storm: 0, duration: 0.9, ease: 'power2.out' })

      for (let i = 0; i < 12; i += 1) {
        pulsesRef.current.push({
          x: originX + (Math.random() - 0.5) * (rect ? rect.width * 0.8 : 220),
          y: originY,
          vx: (Math.random() - 0.5) * 2.6,
          vy: -(2.4 + Math.random() * 2.2),
          radius: 2.2 + Math.random() * 1.6,
          alpha: 0.95,
          hue: i % 2 === 0 ? PULSE_COLORS.orange : PULSE_COLORS.violet,
          trail: [],
        })
      }
    },
    triggerSuccessBurst(rect) {
      if (stateRef.current.reducedMotion) return
      const { width, height } = stateRef.current
      const originX = rect ? rect.left + rect.width * 0.5 : width * 0.5
      const originY = rect ? rect.top + rect.height * 0.25 : height * 0.52

      gsap
        .timeline({ overwrite: 'auto' })
        .to(fxRef.current, { flood: 1, skyBoost: 0.85, duration: 0.24, ease: 'power2.out' })
        .to(fxRef.current, { flood: 0, skyBoost: 0, duration: 1.4, ease: 'power2.out' })

      for (let i = 0; i < 18; i += 1) {
        pulsesRef.current.push({
          x: originX + (Math.random() - 0.5) * (rect ? rect.width * 0.9 : 260),
          y: originY,
          vx: (Math.random() - 0.5) * 2.4,
          vy: -(3.4 + Math.random() * 2.6),
          radius: 2.8 + Math.random() * 2,
          alpha: 1,
          hue: i % 3 === 0 ? PULSE_COLORS.emerald : i % 3 === 1 ? PULSE_COLORS.cyan : PULSE_COLORS.violet,
          trail: [],
        })
      }
    },
  }))

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    stateRef.current.reducedMotion = mediaQuery.matches
    const onMotionChange = (e: MediaQueryListEvent) => {
      stateRef.current.reducedMotion = e.matches
    }
    mediaQuery.addEventListener('change', onMotionChange)

    const stars: Star[] = Array.from({ length: 90 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.54,
      r: 0.5 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.4 + Math.random() * 0.85,
    }))

    const dust: AmbientParticle[] = Array.from({ length: 30 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.82,
      r: 0.7 + Math.random() * 1.4,
      vy: 0.00016 + Math.random() * 0.00028,
      alpha: 0.16 + Math.random() * 0.34,
      phase: Math.random() * Math.PI * 2,
    }))

    let cachedSkyGrad: CanvasGradient | null = null
    let cachedLakeGrad: CanvasGradient | null = null
    let cachedMtnGrad: CanvasGradient | null = null
    let cachedReflGrad: CanvasGradient | null = null

    type PaletteStop = { stop: number; rgb: string; tuple?: [number, number, number] }

    const PALETTE_LAYER_A: PaletteStop[] = [
      { stop: 0, rgb: '236, 72, 153', tuple: [236, 72, 153] },
      { stop: 0.28, rgb: '168, 85, 247', tuple: [168, 85, 247] },
      { stop: 0.58, rgb: '59, 130, 246', tuple: [59, 130, 246] },
      { stop: 0.84, rgb: '34, 211, 238', tuple: [34, 211, 238] },
      { stop: 1, rgb: '16, 185, 129', tuple: [16, 185, 129] },
    ]
    const PALETTE_LAYER_B: PaletteStop[] = [
      { stop: 0, rgb: '16, 185, 129', tuple: [16, 185, 129] },
      { stop: 0.25, rgb: '45, 212, 191', tuple: [45, 212, 191] },
      { stop: 0.52, rgb: '34, 211, 238', tuple: [34, 211, 238] },
      { stop: 0.78, rgb: '139, 92, 246', tuple: [139, 92, 246] },
      { stop: 1, rgb: '236, 72, 153', tuple: [236, 72, 153] },
    ]
    const PALETTE_LAYER_C: PaletteStop[] = [
      { stop: 0, rgb: '251, 146, 60', tuple: [251, 146, 60] },
      { stop: 0.2, rgb: '52, 211, 153', tuple: [52, 211, 153] },
      { stop: 0.48, rgb: '34, 211, 238', tuple: [34, 211, 238] },
      { stop: 0.76, rgb: '56, 189, 248', tuple: [56, 189, 248] },
      { stop: 1, rgb: '168, 85, 247', tuple: [168, 85, 247] },
    ]
    const PALETTE_REFL_A: PaletteStop[] = [
      { stop: 0, rgb: '16, 185, 129', tuple: [16, 185, 129] },
      { stop: 0.3, rgb: '45, 212, 191', tuple: [45, 212, 191] },
      { stop: 0.6, rgb: '34, 211, 238', tuple: [34, 211, 238] },
      { stop: 0.85, rgb: '139, 92, 246', tuple: [139, 92, 246] },
      { stop: 1, rgb: '236, 72, 153', tuple: [236, 72, 153] },
    ]
    const PALETTE_REFL_B: PaletteStop[] = [
      { stop: 0, rgb: '251, 146, 60', tuple: [251, 146, 60] },
      { stop: 0.28, rgb: '52, 211, 153', tuple: [52, 211, 153] },
      { stop: 0.6, rgb: '56, 189, 248', tuple: [56, 189, 248] },
      { stop: 1, rgb: '168, 85, 247', tuple: [168, 85, 247] },
    ]

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      const w = window.innerWidth
      const h = window.innerHeight
      stateRef.current.width = w
      stateRef.current.height = h
      canvas.width = Math.floor(w * dpr)
      canvas.height = Math.floor(h * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const shoreY = h * 0.61
      const maxPeakH = Math.min(h * 0.19, 155)

      const sky = ctx.createLinearGradient(0, 0, 0, shoreY)
      sky.addColorStop(0, '#020510')
      sky.addColorStop(0.5, '#051029')
      sky.addColorStop(1, '#091b3b')
      cachedSkyGrad = sky

      const lake = ctx.createLinearGradient(0, shoreY, 0, h)
      lake.addColorStop(0, '#081733')
      lake.addColorStop(0.5, '#051026')
      lake.addColorStop(1, '#020612')
      cachedLakeGrad = lake

      const mtn = ctx.createLinearGradient(0, shoreY - maxPeakH, 0, shoreY)
      mtn.addColorStop(0, '#475e80')
      mtn.addColorStop(0.45, '#1b2b4a')
      mtn.addColorStop(1, '#091328')
      cachedMtnGrad = mtn

      const refl = ctx.createLinearGradient(0, shoreY, 0, shoreY + maxPeakH * 0.88)
      refl.addColorStop(0, 'rgba(13, 24, 52, 0.84)')
      refl.addColorStop(0.55, 'rgba(9, 19, 42, 0.48)')
      refl.addColorStop(1, 'rgba(4, 10, 24, 0.08)')
      cachedReflGrad = refl
    }

    resize()
    window.addEventListener('resize', resize, { passive: true })

    let rafId = 0
    const startTime = performance.now()

    /**
     * Computes an organic multi-octave Aurora wave Y position along nx (0..1).
     */
    const getCurtainY = (
      nx: number,
      t: number,
      baseY: number,
      waveAmp: number,
      speed: number,
      phase: number,
      invert: boolean,
      rippleT: number,
    ) => {
      const fold =
        Math.sin(nx * 3.8 + t * speed + phase) * waveAmp +
        Math.sin(nx * 7.9 - t * speed * 1.28 + phase * 1.6) * (waveAmp * 0.48) +
        Math.cos(nx * 13.4 + t * speed * 0.72 + phase * 0.7) * (waveAmp * 0.22) +
        (invert ? Math.sin(nx * 20 + rippleT * 2.8) * 4.5 : 0)
      return baseY + fold
    }

    /**
     * Draws an authentic undulating Northern Lights curtain with a bright glowing lower rim,
     * organic non-uniform vertical ray striations (never repetitive bars), and smooth upward fade.
     */
    const drawAuroraCurtain = (
      t: number,
      w: number,
      baseY: number,
      curtainHeight: number,
      waveAmp: number,
      speed: number,
      phase: number,
      palette: PaletteStop[],
      intensity: number,
      invert = false,
      rippleT = 0,
    ) => {
      const sampleColor = (nx: number) => {
        const clamped = Math.max(0, Math.min(1, nx))
        for (let i = 0; i < palette.length - 1; i += 1) {
          const a = palette[i]
          const b = palette[i + 1]
          if (clamped >= a.stop && clamped <= b.stop) {
            const localT = (clamped - a.stop) / Math.max(0.0001, b.stop - a.stop)
            const [r1, g1, b1] = a.tuple ?? (a.rgb.split(',').map((v) => Number(v.trim())) as [number, number, number])
            const [r2, g2, b2] = b.tuple ?? (b.rgb.split(',').map((v) => Number(v.trim())) as [number, number, number])
            const r = Math.round(r1 + (r2 - r1) * localT)
            const g = Math.round(g1 + (g2 - g1) * localT)
            const bl = Math.round(b1 + (b2 - b1) * localT)
            return `${r}, ${g}, ${bl}`
          }
        }
        return palette[palette.length - 1].rgb
      }

      const steps = 56
      const rimPoints: Array<{ x: number; y: number; nx: number }> = []
      for (let i = 0; i <= steps; i += 1) {
        const nx = i / steps
        const x = nx * w
        const y = getCurtainY(nx, t, baseY, waveAmp, speed, phase, invert, rippleT)
        rimPoints.push({ x, y, nx })
      }

      ctx.save()
      ctx.globalCompositeOperation = 'screen'

      // 1. Overlapping organic curtain plumes / natural vertical ray striations
      const colW = (w / steps) * 2.35
      for (let i = 0; i <= steps; i += 1) {
        const pt = rimPoints[i]
        const edgeFade = Math.sin(pt.nx * Math.PI)
        // Multi-frequency organic brightness modulation (no repetitive spacing)
        const foldMod =
          0.42 +
          0.34 * Math.sin(pt.nx * 5.7 + t * speed * 1.15 + phase) +
          0.24 * Math.cos(pt.nx * 14.3 - t * speed * 1.7 + phase * 2.1)
        const rayHeightMod =
          0.74 +
          0.26 * Math.sin(pt.nx * 9.2 - t * speed * 0.9 + phase * 1.3) +
          0.14 * Math.cos(pt.nx * 19.6 + t * speed * 1.4)

        const alpha = Math.max(0, Math.min(0.62, edgeFade * Math.max(0.12, foldMod) * intensity * 0.44))
        if (alpha < 0.015) continue

        const plumeH = curtainHeight * rayHeightMod
        const topY = invert ? pt.y + plumeH : pt.y - plumeH
        const tilt = Math.sin(pt.nx * 6.5 + t * 0.35 + phase) * (invert ? 10 : -14)
        const rgb = sampleColor(pt.nx + Math.sin(t * 0.2 + phase) * 0.08)

        const grad = ctx.createLinearGradient(pt.x, pt.y, pt.x + tilt, topY)
        grad.addColorStop(0, `rgba(${rgb}, 0)`)
        grad.addColorStop(0.1, `rgba(${rgb}, ${alpha})`)
        grad.addColorStop(0.42, `rgba(${rgb}, ${alpha * 0.52})`)
        grad.addColorStop(1, `rgba(${rgb}, 0)`)

        ctx.strokeStyle = grad
        ctx.lineWidth = colW * (0.85 + 0.35 * Math.sin(pt.nx * 11.1 + t * 0.8))
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(pt.x, pt.y)
        ctx.lineTo(pt.x + tilt, topY)
        ctx.stroke()
      }

      // 2. Luminous lower rim edge (characteristic glowing bottom ribbon of Aurora Borealis)
      const rimGrad = ctx.createLinearGradient(0, baseY, w, baseY)
      for (const stop of palette) {
        rimGrad.addColorStop(stop.stop, `rgba(${stop.rgb}, ${Math.min(0.85, intensity * (invert ? 0.42 : 0.72))})`)
      }
      ctx.beginPath()
      ctx.moveTo(rimPoints[0].x, rimPoints[0].y)
      for (let i = 0; i < rimPoints.length - 1; i += 1) {
        const xc = (rimPoints[i].x + rimPoints[i + 1].x) * 0.5
        const yc = (rimPoints[i].y + rimPoints[i + 1].y) * 0.5
        ctx.quadraticCurveTo(rimPoints[i].x, rimPoints[i].y, xc, yc)
      }
      ctx.lineTo(rimPoints[rimPoints.length - 1].x, rimPoints[rimPoints.length - 1].y)
      ctx.strokeStyle = rimGrad
      // Fast two-pass screen glow instead of expensive per-frame shadowBlur
      ctx.globalAlpha = 0.28
      ctx.lineWidth = invert ? 11 : 16
      ctx.stroke()
      ctx.globalAlpha = 1
      ctx.lineWidth = invert ? 4 : 5.5
      ctx.stroke()

      ctx.restore()
    }

    /**
     * Draws the central jagged snowy mountain silhouette and its vertically-inverted lake reflection.
     */
    const drawMountains = (w: number, shoreY: number, maxPeakH: number, inverted: boolean, t: number) => {
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(0, shoreY)
      for (let i = 0; i < MOUNTAIN_PEAKS.length; i += 1) {
        const [px, py] = MOUNTAIN_PEAKS[i]
        const x = px * w + (inverted ? Math.sin(t * 1.8 + py * 9) * 3 : 0)
        const y = inverted ? shoreY + py * maxPeakH * 0.86 : shoreY - py * maxPeakH
        ctx.lineTo(x, y)
      }
      ctx.lineTo(w, shoreY)
      ctx.closePath()

      if (inverted) {
        if (cachedReflGrad) {
          ctx.fillStyle = cachedReflGrad
          ctx.fill()
        }
      } else {
        if (cachedMtnGrad) {
          ctx.fillStyle = cachedMtnGrad
          ctx.fill()
        }

        // Snow-lit ridge highlights on the left-facing slopes
        for (let i = 1; i < MOUNTAIN_PEAKS.length - 1; i += 2) {
          const [px, py] = MOUNTAIN_PEAKS[i]
          const [prevX, prevY] = MOUNTAIN_PEAKS[i - 1]
          const [nextX, nextY] = MOUNTAIN_PEAKS[i + 1]
          const peakX = px * w
          const peakY = shoreY - py * maxPeakH
          ctx.beginPath()
          ctx.moveTo(peakX, peakY)
          ctx.lineTo((px + (prevX - px) * 0.42) * w, shoreY - (py + (prevY - py) * 0.42) * maxPeakH)
          ctx.lineTo((px + (nextX - px) * 0.18) * w, shoreY - (py + (nextY - py) * 0.35) * maxPeakH)
          ctx.closePath()
          ctx.fillStyle = 'rgba(219, 238, 255, 0.34)'
          ctx.fill()
        }
      }
      ctx.restore()
    }

    const renderFrame = (now: number) => {
      const {
        width: w,
        height: h,
        focusActive,
        focusX,
        reducedMotion,
      } = stateRef.current
      const fx = fxRef.current
      const t = reducedMotion ? 2.4 : (now - startTime) * 0.001

      const energy = 1 + fx.hover * 0.2 + fx.surge * 0.42 + fx.skyBoost + fx.flood * 0.35

      const shoreY = h * 0.61
      const maxPeakH = Math.min(h * 0.19, 155)

      // 1. Deep Arctic Night Sky
      if (cachedSkyGrad) {
        ctx.fillStyle = cachedSkyGrad
        ctx.fillRect(0, 0, w, shoreY)
      }

      // 2. Twinkling Stars
      for (const s of stars) {
        const twinkle = reducedMotion ? 0.72 : 0.4 + 0.6 * Math.sin(t * s.speed + s.phase)
        ctx.fillStyle = `rgba(235, 246, 255, ${twinkle * 0.85})`
        ctx.beginPath()
        ctx.arc(s.x * w, s.y * h, s.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // 3. Multi-Layer Parallax Flowing Aurora Borealis Curtains
      // Layer A (Far High-Altitude Veil): Pink -> Violet -> Blue -> Cyan
      drawAuroraCurtain(
        t,
        w,
        shoreY * 0.44,
        h * 0.34,
        h * 0.045,
        0.22,
        0.5,
        PALETTE_LAYER_A,
        0.72 * energy,
      )

      // Layer B (Mid-Altitude Main Curtain): Emerald -> Teal -> Cyan -> Violet
      drawAuroraCurtain(
        t,
        w,
        shoreY * 0.62,
        h * 0.42,
        h * 0.06,
        0.34,
        2.15,
        PALETTE_LAYER_B,
        0.95 * energy,
      )

      // Layer C (Foreground Dancing Horizon Ribbon): Warm Orange -> Emerald -> Cyan -> Violet
      drawAuroraCurtain(
        t,
        w,
        shoreY * 0.77,
        h * 0.32,
        h * 0.052,
        0.46,
        4.1,
        PALETTE_LAYER_C,
        0.88 * energy,
      )

      // Error Storm Flash (on invalid login) or Success/Password Flood Wave
      if (fx.storm > 0.01) {
        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        ctx.fillStyle = `rgba(244, 63, 94, ${fx.storm * 0.22})`
        ctx.fillRect(0, 0, w, shoreY)
        ctx.restore()
      }
      if (fx.flood > 0.01) {
        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        const floodGrad = ctx.createRadialGradient(w * 0.5, shoreY * 0.65, 20, w * 0.5, shoreY * 0.5, w * 0.72)
        floodGrad.addColorStop(0, `rgba(52, 245, 198, ${fx.flood * 0.42})`)
        floodGrad.addColorStop(0.5, `rgba(56, 189, 248, ${fx.flood * 0.28})`)
        floodGrad.addColorStop(1, 'rgba(139, 92, 246, 0)')
        ctx.fillStyle = floodGrad
        ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      // 4. Focus / Hover Light Response
      if (focusActive || fx.hover > 0.02 || fx.surge > 0.02) {
        const beamX = (focusActive ? focusX : 0.5) * w
        const beamIntensity = Math.max(focusActive ? 0.12 : 0, fx.hover * 0.14, fx.surge * 0.26)
        const beamGrad = ctx.createRadialGradient(beamX, h * 0.5, 10, beamX, h * 0.44, Math.max(w, h) * 0.28)
        beamGrad.addColorStop(0, `rgba(56, 232, 255, ${beamIntensity})`)
        beamGrad.addColorStop(0.55, `rgba(168, 85, 247, ${beamIntensity * 0.58})`)
        beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)')
        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        ctx.fillStyle = beamGrad
        ctx.fillRect(0, 0, w, h)
        ctx.restore()
      }

      // 5. Central Snowy Mountains
      drawMountains(w, shoreY, maxPeakH, false, t)

      // 6. Reflective Frozen Lake Below Mountains
      if (cachedLakeGrad) {
        ctx.fillStyle = cachedLakeGrad
        ctx.fillRect(0, shoreY, w, h - shoreY)
      }

      // Inverted Parallax Aurora Reflections on the Frozen Lake
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, shoreY, w, h - shoreY)
      ctx.clip()

      drawAuroraCurtain(
        t,
        w,
        shoreY + 14,
        (h - shoreY) * 0.72,
        (h - shoreY) * 0.08,
        0.34,
        2.15,
        PALETTE_REFL_A,
        0.65 * energy,
        true,
        t,
      )

      drawAuroraCurtain(
        t,
        w,
        shoreY + 26,
        (h - shoreY) * 0.56,
        (h - shoreY) * 0.06,
        0.46,
        4.1,
        PALETTE_REFL_B,
        0.48 * energy,
        true,
        t,
      )

      // Vertically Inverted Mountain Reflection
      drawMountains(w, shoreY, maxPeakH, true, t)

      // Subtle Horizontal Lake Ripples
      ctx.strokeStyle = 'rgba(186, 242, 255, 0.085)'
      ctx.lineWidth = 1
      for (let ry = shoreY + 6; ry < h; ry += 7) {
        const shiftX = Math.sin(t * 1.15 + ry * 0.2) * 14
        ctx.beginPath()
        ctx.moveTo(shiftX, ry)
        ctx.lineTo(w + shiftX, ry)
        ctx.stroke()
      }
      ctx.restore()

      // 7. Subtle Floating Atmospheric Particles
      for (const p of dust) {
        if (!reducedMotion) {
          p.y -= p.vy
          if (p.y < 0.04) p.y = 0.84
        }
        const driftX = Math.sin(t * 0.65 + p.phase) * 7
        ctx.fillStyle = `rgba(196, 244, 255, ${p.alpha})`
        ctx.beginPath()
        ctx.arc(p.x * w + driftX, p.y * h, p.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // 8. Keystroke Glowing Energy Pulses Travelling Upward Toward Aurora Sky
      if (!reducedMotion && pulsesRef.current.length > 0) {
        ctx.save()
        ctx.globalCompositeOperation = 'screen'
        for (let i = pulsesRef.current.length - 1; i >= 0; i -= 1) {
          const pulse = pulsesRef.current[i]
          pulse.trail.push({ x: pulse.x, y: pulse.y })
          if (pulse.trail.length > 12) pulse.trail.shift()

          pulse.x += pulse.vx + Math.sin(t * 4.5 + i) * 0.22
          pulse.y += pulse.vy
          pulse.vy *= 1.016
          pulse.alpha -= 0.012

          for (let j = 0; j < pulse.trail.length; j += 1) {
            const pt = pulse.trail[j]
            const ratio = (j + 1) / pulse.trail.length
            ctx.fillStyle = `rgba(${pulse.hue}, ${pulse.alpha * ratio * 0.5})`
            ctx.beginPath()
            ctx.arc(pt.x, pt.y, pulse.radius * ratio * 0.9, 0, Math.PI * 2)
            ctx.fill()
          }

          const orbGrad = ctx.createRadialGradient(
            pulse.x,
            pulse.y,
            0,
            pulse.x,
            pulse.y,
            pulse.radius * 4.5,
          )
          orbGrad.addColorStop(0, `rgba(255, 255, 255, ${pulse.alpha})`)
          orbGrad.addColorStop(0.35, `rgba(${pulse.hue}, ${pulse.alpha * 0.85})`)
          orbGrad.addColorStop(1, `rgba(${pulse.hue}, 0)`)
          ctx.fillStyle = orbGrad
          ctx.beginPath()
          ctx.arc(pulse.x, pulse.y, pulse.radius * 4.5, 0, Math.PI * 2)
          ctx.fill()

          if (pulse.alpha <= 0.02 || pulse.y < h * 0.06) {
            pulsesRef.current.splice(i, 1)
          }
        }
        ctx.restore()
      }

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame)
      }
    }

    rafId = requestAnimationFrame(renderFrame)

    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
      mediaQuery.removeEventListener('change', onMotionChange)
    }
  }, [])

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#020510]">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full block" />
    </div>
  )
})

export default AuroraBackground
