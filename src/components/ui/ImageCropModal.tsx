import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Check,
  Move,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import Modal from './Modal'
import Button from './Button'

export interface ImageCropModalProps {
  isOpen: boolean
  file: File | null
  title?: string
  shape?: 'round' | 'rect'
  aspect?: number
  preserveOriginalAspect?: boolean
  fitMode?: 'cover' | 'contain'
  maxBytes?: number
  outputWidth?: number
  onCancel: () => void
  onConfirm: (editedFile: File, previewUrl: string) => void
}

function drawTransformedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number,
  zoom: number,
  totalDegrees: number,
  offsetX: number,
  offsetY: number,
  scaleFactor = 1,
  fitMode: 'cover' | 'contain' = 'cover',
) {
  ctx.clearRect(0, 0, canvasWidth, canvasHeight)

  const baseScale =
    fitMode === 'contain'
      ? Math.min(canvasWidth / img.naturalWidth, canvasHeight / img.naturalHeight)
      : Math.max(canvasWidth / img.naturalWidth, canvasHeight / img.naturalHeight)

  ctx.save()
  ctx.translate(
    canvasWidth / 2 + offsetX * scaleFactor,
    canvasHeight / 2 + offsetY * scaleFactor,
  )
  ctx.rotate((totalDegrees * Math.PI) / 180)
  ctx.scale(baseScale * zoom, baseScale * zoom)
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2)
  ctx.restore()
}

export default function ImageCropModal({
  isOpen,
  file,
  title = 'Edit & Crop Photo',
  shape = 'round',
  aspect = 1,
  preserveOriginalAspect = false,
  fitMode = 'cover',
  maxBytes = 2 * 1024 * 1024,
  outputWidth = shape === 'round' ? 512 : 1080,
  onCancel,
  onConfirm,
}: ImageCropModalProps) {
  const [imgElement, setImgElement] = useState<HTMLImageElement | null>(null)
  const effectiveAspect =
    shape === 'round'
      ? 1
      : preserveOriginalAspect && imgElement && imgElement.naturalHeight > 0
        ? imgElement.naturalWidth / imgElement.naturalHeight
        : aspect
  const editorWidth =
    effectiveAspect >= 1
      ? 320
      : Math.max(160, Math.round(280 * effectiveAspect))
  const editorHeight = Math.max(120, Math.round(editorWidth / effectiveAspect))
  const [zoom, setZoom] = useState(1)
  const [baseRotation, setBaseRotation] = useState(0)
  const [fineAngle, setFineAngle] = useState(0)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const dragStartRef = useRef<{ x: number; y: number; origX: number; origY: number } | null>(null)
  const editorCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null)

  const totalAngle = baseRotation + fineAngle

  const resetTransforms = useCallback(() => {
    setZoom(1)
    setBaseRotation(0)
    setFineAngle(0)
    setOffset({ x: 0, y: 0 })
    setError(null)
  }, [])

  useEffect(() => {
    if (!isOpen || !file) {
      setImgElement(null)
      return
    }

    resetTransforms()
    const objectUrl = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      setImgElement(img)
    }
    img.onerror = () => {
      setError('Unable to read the selected image file.')
    }
    img.src = objectUrl

    return () => {
      URL.revokeObjectURL(objectUrl)
    }
  }, [file, isOpen, resetTransforms])

  useEffect(() => {
    if (!imgElement) return

    const editorCanvas = editorCanvasRef.current
    if (editorCanvas) {
      const ctx = editorCanvas.getContext('2d')
      if (ctx) {
        drawTransformedImage(
          ctx,
          imgElement,
          editorWidth,
          editorHeight,
          zoom,
          totalAngle,
          offset.x,
          offset.y,
          1,
          fitMode,
        )
      }
    }

    const previewCanvas = previewCanvasRef.current
    if (previewCanvas) {
      const pCtx = previewCanvas.getContext('2d')
      if (pCtx) {
        const pW = previewCanvas.width
        const pH = previewCanvas.height
        const scale = pW / editorWidth
        drawTransformedImage(
          pCtx,
          imgElement,
          pW,
          pH,
          zoom,
          totalAngle,
          offset.x,
          offset.y,
          scale,
          fitMode,
        )
      }
    }
  }, [imgElement, editorWidth, editorHeight, zoom, totalAngle, offset, fitMode])

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    setDragging(true)
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      origX: offset.x,
      origY: offset.y,
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragging || !dragStartRef.current) return
    const dx = e.clientX - dragStartRef.current.x
    const dy = e.clientY - dragStartRef.current.y
    setOffset({
      x: dragStartRef.current.origX + dx,
      y: dragStartRef.current.origY + dy,
    })
  }

  function handlePointerUp() {
    setDragging(false)
    dragStartRef.current = null
  }

  function handleCropKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step = e.shiftKey ? 16 : 6
    if (e.key === 'ArrowLeft') {
      e.preventDefault()
      setOffset((o) => ({ ...o, x: o.x - step }))
    } else if (e.key === 'ArrowRight') {
      e.preventDefault()
      setOffset((o) => ({ ...o, x: o.x + step }))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setOffset((o) => ({ ...o, y: o.y - step }))
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      setOffset((o) => ({ ...o, y: o.y + step }))
    }
  }

  async function canvasToFileUnderLimit(
    canvas: HTMLCanvasElement,
    originalName: string,
    preferPng: boolean,
  ): Promise<File> {
    const baseName = originalName.replace(/\.[^.]+$/, '') || 'edited-photo'
    const candidates: Array<{ mime: string; ext: string; quality?: number }> = preferPng
      ? [
          { mime: 'image/png', ext: 'png' },
          { mime: 'image/webp', ext: 'webp', quality: 0.92 },
          { mime: 'image/webp', ext: 'webp', quality: 0.8 },
          { mime: 'image/jpeg', ext: 'jpg', quality: 0.85 },
        ]
      : [
          { mime: 'image/webp', ext: 'webp', quality: 0.92 },
          { mime: 'image/jpeg', ext: 'jpg', quality: 0.9 },
          { mime: 'image/jpeg', ext: 'jpg', quality: 0.78 },
          { mime: 'image/jpeg', ext: 'jpg', quality: 0.65 },
        ]

    for (const candidate of candidates) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, candidate.mime, candidate.quality),
      )
      if (blob && blob.size <= maxBytes) {
        return new File([blob], `${baseName}-edited.${candidate.ext}`, {
          type: candidate.mime,
        })
      }
    }

    throw new Error('Edited image exceeds the allowed file size limit. Try zooming out or using a smaller image.')
  }

  async function handleConfirm() {
    if (!imgElement || !file) return
    try {
      setSaving(true)
      setError(null)

      // Preserve the original full image verbatim when unedited in contain mode
      if (
        fitMode === 'contain' &&
        zoom === 1 &&
        totalAngle === 0 &&
        offset.x === 0 &&
        offset.y === 0
      ) {
        const previewUrl = URL.createObjectURL(file)
        onConfirm(file, previewUrl)
        return
      }

      const outW = outputWidth
      const outH = Math.round(outW / effectiveAspect)
      const outCanvas = document.createElement('canvas')
      outCanvas.width = outW
      outCanvas.height = outH
      const ctx = outCanvas.getContext('2d')
      if (!ctx) {
        throw new Error('Canvas rendering is unavailable in this browser.')
      }

      const scaleFactor = outW / editorWidth
      drawTransformedImage(
        ctx,
        imgElement,
        outW,
        outH,
        zoom,
        totalAngle,
        offset.x,
        offset.y,
        scaleFactor,
        fitMode,
      )

      const preferPng = file.type === 'image/png'
      const editedFile = await canvasToFileUnderLimit(outCanvas, file.name, preferPng)
      const previewUrl = URL.createObjectURL(editedFile)
      onConfirm(editedFile, previewUrl)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export edited image.')
    } finally {
      setSaving(false)
    }
  }

  const previewWidth = 140
  const previewHeight = Math.round(previewWidth / effectiveAspect)

  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      subtitle="Drag to reposition, zoom, and rotate to frame your final image before uploading."
      maxWidth="xl"
      isSubmitting={saving}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={saving || !imgElement}
            icon={<Check className="w-4 h-4" />}
            onClick={() => void handleConfirm()}
          >
            {saving ? 'Processing...' : 'Save Edited Image'}
          </Button>
        </div>
      }
    >
      <div className="space-y-5">
        {error && (
          <div className="p-3 rounded-2xl bg-rose-500/20 border border-rose-300/40 text-xs text-rose-100">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-start">
          {/* Interactive Crop Viewport */}
          <div className="md:col-span-2 flex flex-col items-center gap-2">
            <div
              role="application"
              tabIndex={0}
              aria-label="Image crop area. Drag or use arrow keys to reposition."
              onKeyDown={handleCropKeyDown}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ width: `min(${editorWidth}px, 100%)`, aspectRatio: `${editorWidth} / ${editorHeight}` }}
              className="relative overflow-hidden rounded-2xl border-2 border-white/35 bg-[#060917] shadow-inner select-none touch-none cursor-grab active:cursor-grabbing focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
            >
              <canvas
                ref={editorCanvasRef}
                width={editorWidth}
                height={editorHeight}
                className="block w-full h-full pointer-events-none"
              />

              {/* Crop Mask Overlay */}
              {shape === 'round' ? (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    boxShadow: '0 0 0 9999px rgba(6, 10, 24, 0.6)',
                    borderRadius: '9999px',
                    border: '2px solid rgba(255, 255, 255, 0.9)',
                  }}
                />
              ) : (
                <div className="absolute inset-0 pointer-events-none border-2 border-white/85">
                  <div className="absolute inset-x-0 top-1/3 border-t border-white/30" />
                  <div className="absolute inset-x-0 top-2/3 border-t border-white/30" />
                  <div className="absolute inset-y-0 left-1/3 border-l border-white/30" />
                  <div className="absolute inset-y-0 left-2/3 border-l border-white/30" />
                </div>
              )}
            </div>

            <p className="text-xs text-slate-200 inline-flex items-center gap-1.5 text-center">
              <Move className="w-3.5 h-3.5 shrink-0" />
              Drag or use arrow keys to reposition • {shape === 'round' ? 'Circular profile crop' : 'Rectangular crop'}
            </p>
          </div>

          {/* Final Result Preview */}
          <div className="glass-subcard p-4 flex flex-col items-center gap-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-200">
              Final Preview
            </p>
            <div
              className={`overflow-hidden border-2 border-white/75 shadow-lg bg-white/10 ${
                shape === 'round' ? 'rounded-full' : 'rounded-xl'
              }`}
              style={{ width: `${previewWidth}px`, height: `${previewHeight}px` }}
            >
              <canvas
                ref={previewCanvasRef}
                width={previewWidth}
                height={previewHeight}
                className="block w-full h-full"
              />
            </div>
            <div className="text-xs text-slate-200 text-center space-y-0.5 tabular-nums">
              <p>Zoom: {zoom.toFixed(2)}x</p>
              <p>Angle: {totalAngle.toFixed(1)}°</p>
            </div>
          </div>
        </div>

        {/* Editing Controls */}
        <div className="glass-subcard p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-100">
                <span className="inline-flex items-center gap-1.5">
                  <ZoomIn className="w-3.5 h-3.5" />
                  Zoom
                </span>
                <span className="tabular-nums">{zoom.toFixed(2)}x</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full border border-white/25 bg-white/12 hover:bg-white/22 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  aria-label="Zoom out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <input
                  type="range"
                  min={0.5}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-violet-400"
                  aria-label="Zoom level"
                />
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.15).toFixed(2))))}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full border border-white/25 bg-white/12 hover:bg-white/22 text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                  aria-label="Zoom in"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-100">
                <span className="inline-flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  Fine Angle
                </span>
                <span className="tabular-nums">{fineAngle > 0 ? `+${fineAngle}` : fineAngle}°</span>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                step={0.5}
                value={fineAngle}
                onChange={(e) => setFineAngle(Number(e.target.value))}
                className="w-full accent-cyan-400"
                aria-label="Fine rotation angle"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/15">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={<RotateCcw className="w-3.5 h-3.5" />}
                onClick={() => setBaseRotation((r) => r - 90)}
              >
                Rotate Left 90°
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={<RotateCw className="w-3.5 h-3.5" />}
                onClick={() => setBaseRotation((r) => r + 90)}
              >
                Rotate Right 90°
              </Button>
            </div>

            <Button type="button" size="sm" variant="ghost" onClick={resetTransforms}>
              Reset Editing
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
