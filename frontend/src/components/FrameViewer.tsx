import { useEffect, useRef, useState } from 'react'
import { globalPerf } from '../engine/perf'

interface FrameViewerProps {
  frameUrl: string
  thumbUrl: string
  crossfadeMs: number
  alt?: string
}

interface BufferState {
  src: string
  isThumb: boolean
}

export function FrameViewer({
  frameUrl,
  thumbUrl,
  crossfadeMs,
  alt = 'Street view frame',
}: FrameViewerProps) {
  const [buffers, setBuffers] = useState<[BufferState, BufferState]>([
    { src: thumbUrl, isThumb: true },
    { src: '', isThumb: true },
  ])
  const [activeBuf, setActiveBuf] = useState<0 | 1>(0)
  const [fading, setFading] = useState(false)
  const [showSpinner, setShowSpinner] = useState(false)
  const [unavailable, setUnavailable] = useState(false)

  // Zoom & pan state (1x to 3x), resets on every step
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const draggingRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null,
  )
  const pinchRef = useRef<{ dist: number; zoom: number } | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const activeBufRef = useRef<0 | 1>(0)
  activeBufRef.current = activeBuf
  const fadeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setUnavailable(false)

    // Snap any ongoing fade complete immediately
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current)
      fadeTimerRef.current = null
      setFading(false)
    }

    let cancelled = false
    const spinnerTimer = window.setTimeout(() => {
      if (!cancelled) setShowSpinner(true)
    }, 400)

    // Show thumb immediately in current active buffer if nothing loaded yet or during load
    const cur = activeBufRef.current
    setBuffers((prev) => {
      const next: [BufferState, BufferState] = [...prev] as [BufferState, BufferState]
      next[cur] = { src: thumbUrl, isThumb: true }
      return next
    })

    const loadImage = (url: string): Promise<void> =>
      new Promise((resolve, reject) => {
        const img = new Image()
        img.src = url
        if (typeof img.decode === 'function') {
          img.decode().then(() => resolve()).catch(() => {
            // Fallback for browsers where decode rejects on cached/svg or check onload
            img.onload = () => resolve()
            img.onerror = () => reject(new Error('Image load failed'))
          })
        } else {
          img.onload = () => resolve()
          img.onerror = () => reject(new Error('Image load failed'))
        }
      })

    const run = async () => {
      const t0 = performance.now()
      try {
        await loadImage(frameUrl)
      } catch {
        if (cancelled) return
        // Retry once
        try {
          await loadImage(`${frameUrl}?retry=1`)
        } catch {
          if (cancelled) return
          window.clearTimeout(spinnerTimer)
          setShowSpinner(false)
          setUnavailable(true)
          return
        }
      }

      if (cancelled) return
      globalPerf.recordDecode(performance.now() - t0)
      globalPerf.recordDraw()
      window.clearTimeout(spinnerTimer)
      setShowSpinner(false)

      const nextBuf: 0 | 1 = activeBufRef.current === 0 ? 1 : 0
      setBuffers((prev) => {
        const next: [BufferState, BufferState] = [...prev] as [BufferState, BufferState]
        next[nextBuf] = { src: frameUrl, isThumb: false }
        return next
      })
      setFading(true)
      setActiveBuf(nextBuf)

      fadeTimerRef.current = window.setTimeout(() => {
        setFading(false)
        fadeTimerRef.current = null
      }, crossfadeMs)
    }

    void run()

    return () => {
      cancelled = true
      window.clearTimeout(spinnerTimer)
    }
  }, [frameUrl, thumbUrl, crossfadeMs])

  const clampPan = (nx: number, ny: number, z: number) => {
    const el = containerRef.current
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
      ref={containerRef}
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
      <div
        className="relative w-full h-full"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        {([0, 1] as const).map((idx) => {
          const buf = buffers[idx]
          if (!buf.src) return null
          const isActive = activeBuf === idx
          return (
            <img
              key={idx}
              src={buf.src}
              alt={isActive ? alt : ''}
              draggable={false}
              className={`absolute inset-0 w-full h-full object-contain pointer-events-none ${
                buf.isThumb ? 'blur-[2px] scale-[1.01]' : ''
              }`}
              style={{
                opacity: isActive ? 1 : 0,
                transition: fading ? `opacity ${crossfadeMs}ms ease-out` : 'none',
                willChange: 'opacity',
              }}
            />
          )
        })}
      </div>

      {showSpinner && (
        <div
          className="absolute inset-0 flex items-center justify-center pointer-events-none"
          aria-label="Loading frame"
        >
          <div className="w-8 h-8 rounded-full border-2 border-white/30 border-t-white animate-spin" />
        </div>
      )}

      {unavailable && (
        <div className="absolute top-16 right-4 px-2.5 py-1 rounded bg-amber-900/90 text-amber-100 text-xs font-medium">
          frame unavailable
        </div>
      )}
    </div>
  )
}
