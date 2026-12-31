import { useEffect, useRef, useState } from 'react'
import { globalEngine } from '../engine/engine'

interface EngineCanvasProps {
  nodeId: string | null
  buffering: boolean
  ariaLabel?: string
}

export function EngineCanvas({ nodeId, buffering, ariaLabel = 'Street view' }: EngineCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  )
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null)

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    globalEngine.attachCanvas(el)
    const ro = new ResizeObserver(() => globalEngine.resize())
    ro.observe(el)
    return () => {
      ro.disconnect()
      globalEngine.attachCanvas(null)
    }
  }, [])

  // Reset React zoom/pan state on node change
  useEffect(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }, [nodeId])

  useEffect(() => {
    globalEngine.setZoomPan(zoom, pan.x, pan.y)
  }, [zoom, pan])

  const clampPan = (nx: number, ny: number, z: number) => {
    const el = canvasRef.current
    if (!el || z <= 1) return { x: 0, y: 0 }
    const maxX = ((z - 1) * el.clientWidth) / 2
    const maxY = ((z - 1) * el.clientHeight) / 2
    return {
      x: Math.max(-maxX, Math.min(maxX, nx)),
      y: Math.max(-maxY, Math.min(maxY, ny)),
    }
  }

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    const delta = e.deltaY < 0 ? 0.25 : -0.25
    setZoom((prev) => {
      const next = Math.max(1, Math.min(3, +(prev + delta).toFixed(2)))
      if (next === 1) setPan({ x: 0, y: 0 })
      else setPan((p) => clampPan(p.x, p.y, next))
      return next
    })
  }

  const handlePointerDown = (e: React.PointerEvent) => {
    if (zoom <= 1) return
    draggingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    }
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    const d = draggingRef.current
    if (!d) return
    setPan(clampPan(d.origX + (e.clientX - d.startX), d.origY + (e.clientY - d.startY), zoom))
  }

  const handlePointerUp = () => {
    draggingRef.current = null
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      pinchRef.current = { dist: Math.hypot(dx, dy), zoom }
    }
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX
      const dy = e.touches[0].clientY - e.touches[1].clientY
      const dist = Math.hypot(dx, dy)
      const next = Math.max(1, Math.min(3, pinchRef.current.zoom * (dist / pinchRef.current.dist)))
      setZoom(next)
      if (next === 1) setPan({ x: 0, y: 0 })
    }
  }

  const handleTouchEnd = () => {
    pinchRef.current = null
  }

  return (
    <div
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="relative w-full h-full overflow-hidden bg-black select-none touch-none"
    >
      <canvas
        ref={canvasRef}
        aria-label={ariaLabel}
        className="w-full h-full block"
      />
      {buffering && (
        <div
          className="absolute top-16 right-4 px-2.5 py-1 rounded bg-neutral-900/80 border border-white/15 text-xs text-sky-300 pointer-events-none"
          aria-label="Buffering frames"
        >
          Buffering…
        </div>
      )}
    </div>
  )
}
