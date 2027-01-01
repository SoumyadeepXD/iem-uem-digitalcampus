import type { DecodedFrame } from './cache'

function frameDims(img: DecodedFrame): { w: number; h: number } {
  if ('naturalWidth' in img && img.naturalWidth > 0) {
    return { w: img.naturalWidth, h: img.naturalHeight }
  }
  return { w: img.width || 1, h: img.height || 1 }
}

export function prefersReducedMotion(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.getAttribute('data-reduce-motion') === '1') {
    return true
  }
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

interface MotionBlendState {
  fromFrame: DecodedFrame
  toFrame: DecodedFrame | null
  fromScale: number
  toScale: number
  toAlpha: number
}

export class CanvasRenderer {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private currentFrame: DecodedFrame | null = null
  private prevFrame: DecodedFrame | null = null
  private fadeStart = 0
  private fadeMs = 0
  private fadeBlendZoom = 0
  private motionBlend: MotionBlendState | null = null
  private zoom = 1
  private panX = 0
  private panY = 0
  private rafId: number | null = null
  private onDrawCb?: () => void

  constructor(onDraw?: () => void) {
    this.onDrawCb = onDraw
  }

  attach(canvas: HTMLCanvasElement | null): void {
    this.canvas = canvas
    this.ctx = canvas ? canvas.getContext('2d', { alpha: false }) : null
    if (canvas) {
      this.resize()
      this.renderNow()
    }
  }

  resize(): void {
    if (!this.canvas) return
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const cw = Math.max(1, this.canvas.clientWidth || window.innerWidth)
    const ch = Math.max(1, this.canvas.clientHeight || window.innerHeight)
    const targetW = Math.round(cw * dpr)
    const targetH = Math.round(ch * dpr)
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW
      this.canvas.height = targetH
    }
    this.renderNow()
  }

  setZoomPan(zoom: number, panX: number, panY: number): void {
    this.zoom = Math.max(1, Math.min(3, zoom))
    this.panX = panX
    this.panY = panY
    this.renderNow()
  }

  resetZoomPan(): void {
    this.zoom = 1
    this.panX = 0
    this.panY = 0
  }

  setMotionBlend(state: MotionBlendState | null): void {
    this.motionBlend = state
    if (state) {
      this.prevFrame = null
      this.fadeMs = 0
      this.currentFrame = state.fromFrame
      if (this.rafId !== null) {
        cancelAnimationFrame(this.rafId)
        this.rafId = null
      }
    }
  }

  draw(frame: DecodedFrame, crossfadeMs = 0, blendZoom = 0): void {
    this.motionBlend = null
    if (frame === this.currentFrame) return
    const reduced = prefersReducedMotion()
    const useFade = crossfadeMs > 0 && this.currentFrame !== null && !reduced
    if (useFade) {
      this.prevFrame = this.currentFrame
      this.currentFrame = frame
      this.fadeStart = performance.now()
      this.fadeMs = crossfadeMs
      this.fadeBlendZoom = blendZoom
      this.startFadeLoop()
    } else {
      this.prevFrame = null
      this.currentFrame = frame
      this.fadeMs = 0
      this.fadeBlendZoom = 0
      this.renderNow()
    }
  }

  private startFadeLoop(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    const step = () => {
      this.renderNow()
      if (this.prevFrame && performance.now() - this.fadeStart < this.fadeMs) {
        this.rafId = requestAnimationFrame(step)
      } else {
        this.prevFrame = null
        this.fadeMs = 0
        this.fadeBlendZoom = 0
        this.rafId = null
        this.renderNow()
      }
    }
    this.rafId = requestAnimationFrame(step)
  }

  private drawCoverScaled(
    ctx: CanvasRenderingContext2D,
    img: DecodedFrame,
    cw: number,
    ch: number,
    alpha: number,
    zoomScale: number,
  ): void {
    const { w: iw, h: ih } = frameDims(img)
    const coverScale = Math.max(cw / iw, ch / ih)
    const dw = iw * coverScale
    const dh = ih * coverScale
    const dx = (cw - dw) / 2
    const dy = (ch - dh) / 2

    const ax = cw * 0.5
    const ay = ch * 0.45
    const sdx = zoomScale === 1 ? dx : ax + (dx - ax) * zoomScale
    const sdy = zoomScale === 1 ? dy : ay + (dy - ay) * zoomScale
    const sdw = dw * zoomScale
    const sdh = dh * zoomScale

    ctx.globalAlpha = alpha
    ctx.drawImage(img as CanvasImageSource, sdx, sdy, sdw, sdh)
    ctx.globalAlpha = 1
  }

  renderNow(): void {
    if (!this.canvas || !this.ctx) return
    const ctx = this.ctx
    const cw = this.canvas.width
    const ch = this.canvas.height
    ctx.save()
    if (!this.currentFrame && !this.motionBlend) {
      ctx.fillStyle = '#000000'
      ctx.fillRect(0, 0, cw, ch)
    }

    if (this.zoom !== 1 || this.panX !== 0 || this.panY !== 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      ctx.translate(cw / 2 + this.panX * dpr, ch / 2 + this.panY * dpr)
      ctx.scale(this.zoom, this.zoom)
      ctx.translate(-cw / 2, -ch / 2)
    }

    const reduced = prefersReducedMotion()
    if (this.motionBlend) {
      const mb = this.motionBlend
      const fromScale = reduced ? 1 : mb.fromScale
      const toScale = reduced ? 1 : mb.toScale
      this.drawCoverScaled(ctx, mb.fromFrame, cw, ch, 1, fromScale)
      if (mb.toFrame && mb.toAlpha > 0) {
        this.drawCoverScaled(ctx, mb.toFrame, cw, ch, mb.toAlpha, toScale)
      }
    } else if (this.prevFrame && this.fadeMs > 0) {
      const t = Math.min(1, (performance.now() - this.fadeStart) / this.fadeMs)
      const z = reduced ? 0 : this.fadeBlendZoom
      this.drawCoverScaled(ctx, this.prevFrame, cw, ch, 1, 1 + z * t)
      if (this.currentFrame) {
        this.drawCoverScaled(ctx, this.currentFrame, cw, ch, t, 1 - z * (1 - t))
      }
    } else if (this.currentFrame) {
      this.drawCoverScaled(ctx, this.currentFrame, cw, ch, 1, 1)
    }

    ctx.restore()
    if (this.currentFrame || this.motionBlend) {
      this.onDrawCb?.()
    }
  }

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.canvas = null
    this.ctx = null
    this.currentFrame = null
    this.prevFrame = null
    this.motionBlend = null
  }
}
