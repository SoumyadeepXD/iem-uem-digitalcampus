import type { DecodedFrame } from './cache'

function frameDims(img: DecodedFrame): { w: number; h: number } {
  if ('naturalWidth' in img && img.naturalWidth > 0) {
    return { w: img.naturalWidth, h: img.naturalHeight }
  }
  return { w: img.width || 1, h: img.height || 1 }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export class CanvasRenderer {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private currentFrame: DecodedFrame | null = null
  private prevFrame: DecodedFrame | null = null
  private fadeStart = 0
  private fadeMs = 0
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
    this.ctx = canvas ? canvas.getContext('2d') : null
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

  draw(frame: DecodedFrame, crossfadeMs = 0): void {
    if (frame === this.currentFrame) return
    const useFade = crossfadeMs > 0 && this.currentFrame !== null && !prefersReducedMotion()
    if (useFade) {
      this.prevFrame = this.currentFrame
      this.currentFrame = frame
      this.fadeStart = performance.now()
      this.fadeMs = crossfadeMs
      this.startFadeLoop()
    } else {
      this.prevFrame = null
      this.currentFrame = frame
      this.fadeMs = 0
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
        this.rafId = null
        this.renderNow()
      }
    }
    this.rafId = requestAnimationFrame(step)
  }

  private drawCover(ctx: CanvasRenderingContext2D, img: DecodedFrame, cw: number, ch: number, alpha: number): void {
    const { w: iw, h: ih } = frameDims(img)
    const scale = Math.max(cw / iw, ch / ih)
    const dw = iw * scale
    const dh = ih * scale
    const dx = (cw - dw) / 2
    const dy = (ch - dh) / 2
    ctx.globalAlpha = alpha
    ctx.drawImage(img as CanvasImageSource, dx, dy, dw, dh)
  }

  renderNow(): void {
    if (!this.canvas || !this.ctx) return
    const ctx = this.ctx
    const cw = this.canvas.width
    const ch = this.canvas.height
    ctx.save()
    ctx.clearRect(0, 0, cw, ch)
    ctx.fillStyle = '#000000'
    ctx.fillRect(0, 0, cw, ch)

    if (this.zoom !== 1 || this.panX !== 0 || this.panY !== 0) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      ctx.translate(cw / 2 + this.panX * dpr, ch / 2 + this.panY * dpr)
      ctx.scale(this.zoom, this.zoom)
      ctx.translate(-cw / 2, -ch / 2)
    }

    if (this.prevFrame && this.fadeMs > 0) {
      const t = Math.min(1, (performance.now() - this.fadeStart) / this.fadeMs)
      this.drawCover(ctx, this.prevFrame, cw, ch, 1)
      if (this.currentFrame) {
        this.drawCover(ctx, this.currentFrame, cw, ch, t)
      }
    } else if (this.currentFrame) {
      this.drawCover(ctx, this.currentFrame, cw, ch, 1)
    }

    ctx.restore()
    if (this.currentFrame) {
      this.onDrawCb?.()
    }
  }

  destroy(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId)
    this.canvas = null
    this.ctx = null
    this.currentFrame = null
    this.prevFrame = null
  }
}
