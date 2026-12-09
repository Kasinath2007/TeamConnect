import React from 'react'

export interface WireCubeLoaderProps {
  size?: 'sm' | 'md' | 'lg' | 'fullscreen'
  label?: string
  sublabel?: string
  className?: string
}

/**
 * 2. LOADING ANIMATION: 3D Wire Cube
 * A smooth, lightweight CSS 3D transformed wireframe cube with subtle cyan, blue,
 * and purple edge lighting and ambient central glow.
 * Branded for initial application loading and important loading screens.
 * Respects prefers-reduced-motion.
 */
export default function WireCubeLoader({
  size = 'md',
  label = 'Loading your workspace...',
  sublabel,
  className = '',
}: WireCubeLoaderProps) {
  // Dimension mapping
  const cubeSizes = {
    sm: 36,
    md: 58,
    lg: 84,
    fullscreen: 72,
  }

  const cubeSize = cubeSizes[size]
  const halfSize = cubeSize / 2
  const coreSize = Math.max(12, Math.round(cubeSize * 0.32))

  const cubeNode = (
    <div
      className="tc-cube-scene"
      style={{
        width: cubeSize * 1.8,
        height: cubeSize * 1.8,
      }}
      role="status"
      aria-label={label}
    >
      <div
        className="tc-wire-cube"
        style={{
          width: cubeSize,
          height: cubeSize,
        }}
      >
        {/* 6 Cube Faces */}
        {/* Front */}
        <div
          className="tc-cube-face"
          style={{ transform: `translateZ(${halfSize}px)` }}
        />
        {/* Back */}
        <div
          className="tc-cube-face"
          style={{ transform: `rotateY(180deg) translateZ(${halfSize}px)` }}
        />
        {/* Right */}
        <div
          className="tc-cube-face"
          style={{ transform: `rotateY(90deg) translateZ(${halfSize}px)` }}
        />
        {/* Left */}
        <div
          className="tc-cube-face"
          style={{ transform: `rotateY(-90deg) translateZ(${halfSize}px)` }}
        />
        {/* Top */}
        <div
          className="tc-cube-face"
          style={{ transform: `rotateX(90deg) translateZ(${halfSize}px)` }}
        />
        {/* Bottom */}
        <div
          className="tc-cube-face"
          style={{ transform: `rotateX(-90deg) translateZ(${halfSize}px)` }}
        />

        {/* Central Ambient Luminous Core */}
        <div
          className="tc-wire-cube-core"
          style={{
            width: coreSize,
            height: coreSize,
            marginTop: -coreSize / 2,
            marginLeft: -coreSize / 2,
          }}
        />
      </div>
    </div>
  )

  if (size === 'fullscreen') {
    return (
      <div
        className={`min-h-screen liquid-canvas relative overflow-hidden flex flex-col items-center justify-center p-4 text-white ${className}`}
      >
        {/* Ambient atmospheric lighting */}
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden z-0">
          <div className="absolute top-1/4 left-1/3 w-96 h-96 rounded-full bg-violet-600/20 blur-[130px]" />
          <div className="absolute bottom-1/4 right-1/3 w-96 h-96 rounded-full bg-cyan-500/15 blur-[120px]" />
        </div>

        <div className="relative z-10 glass-surface rounded-3xl p-8 sm:p-10 flex flex-col items-center gap-5 border border-white/20 shadow-2xl">
          {cubeNode}

          {label && (
            <div className="text-center space-y-1">
              <p className="text-sm sm:text-base font-semibold text-white tracking-wide">
                {label}
              </p>
              {sublabel && (
                <p className="text-xs text-slate-300">
                  {sublabel}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className={`flex flex-col items-center justify-center gap-3 p-4 ${className}`}>
      {cubeNode}
      {label && (
        <p className="text-xs sm:text-sm font-medium text-slate-200 tracking-wide text-center">
          {label}
        </p>
      )}
      {sublabel && (
        <p className="text-[11px] text-slate-400 text-center">
          {sublabel}
        </p>
      )}
    </div>
  )
}
