import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef } from 'react'

export function isEquirectangular(
  width: number,
  height: number,
  projection?: 'flat' | 'equirect',
): boolean {
  if (projection === 'equirect') return true
  if (width <= 0 || height <= 0) return false
  const ratio = width / height
  return Math.abs(ratio - 2) / 2 <= 0.02
}

interface EquirectVideoPlayerProps {
  videoEl: HTMLVideoElement | null
  reduceMotion: boolean
}

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`

const FRAG_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform float u_yaw;
uniform float u_pitch;
uniform float u_aspect;
const float PI = 3.14159265359;

void main() {
  float fov = 1.15;
  vec3 dir = normalize(vec3(v_uv.x * u_aspect * fov * 0.5, v_uv.y * fov * 0.5, 1.0));
  float cp = cos(u_pitch);
  float sp = sin(u_pitch);
  vec3 p1 = vec3(dir.x, dir.y * cp - dir.z * sp, dir.y * sp + dir.z * cp);
  float cy = cos(u_yaw);
  float sy = sin(u_yaw);
  vec3 p2 = vec3(p1.x * cy + p1.z * sy, p1.y, -p1.x * sy + p1.z * cy);

  float lon = atan(p2.x, p2.z);
  float lat = asin(clamp(p2.y, -1.0, 1.0));
  vec2 uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI);
  gl_FragColor = texture2D(u_tex, uv);
}
`

export function EquirectVideoPlayer({ videoEl, reduceMotion }: EquirectVideoPlayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const yawRef = useRef(0)
  const pitchRef = useRef(0)
  const interactedRef = useRef(false)
  const dragRef = useRef<{ x: number; y: number } | null>(null)

  const nudge = useCallback((dyaw: number, dpitch: number) => {
    interactedRef.current = true
    yawRef.current += dyaw
    pitchRef.current = Math.max(-1.1, Math.min(1.1, pitchRef.current + dpitch))
  }, [])

  const resetView = useCallback(() => {
    interactedRef.current = true
    yawRef.current = 0
    pitchRef.current = 0
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') nudge(-0.12, 0)
      else if (e.key === 'ArrowRight') nudge(0.12, 0)
      else if (e.key === 'ArrowUp') nudge(0, 0.08)
      else if (e.key === 'ArrowDown') nudge(0, -0.08)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nudge])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !videoEl) return
    const gl = canvas.getContext('webgl')
    if (!gl) return

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!
      gl.shaderSource(s, src)
      gl.compileShader(s)
      return s
    }
    const prog = gl.createProgram()!
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT_SRC))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG_SRC))
    gl.linkProgram(prog)
    gl.useProgram(prog)

    const buf = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW,
    )
    const loc = gl.getAttribLocation(prog, 'a_pos')
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0)

    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)

    const uYaw = gl.getUniformLocation(prog, 'u_yaw')
    const uPitch = gl.getUniformLocation(prog, 'u_pitch')
    const uAspect = gl.getUniformLocation(prog, 'u_aspect')

    let raf = 0
    let lastTs = performance.now()
    const render = (ts: number) => {
      const dt = Math.min(0.1, (ts - lastTs) / 1000)
      lastTs = ts
      if (!interactedRef.current && !reduceMotion) {
        yawRef.current += (2 * Math.PI * dt) / 180 // 2 deg/sec
      }
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const w = Math.max(1, Math.floor(canvas.clientWidth * dpr))
      const h = Math.max(1, Math.floor(canvas.clientHeight * dpr))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      gl.viewport(0, 0, w, h)
      if (videoEl.readyState >= 2) {
        gl.bindTexture(gl.TEXTURE_2D, tex)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl)
        gl.uniform1f(uYaw, yawRef.current)
        gl.uniform1f(uPitch, pitchRef.current)
        gl.uniform1f(uAspect, w / h)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      }
      raf = requestAnimationFrame(render)
    }
    raf = requestAnimationFrame(render)
    return () => cancelAnimationFrame(raf)
  }, [videoEl, reduceMotion])

  return (
    <div className="absolute inset-0">
      <canvas
        ref={canvasRef}
        data-testid="equirect-canvas"
        className="w-full h-full block cursor-grab active:cursor-grabbing"
        onPointerDown={(e) => {
          interactedRef.current = true
          dragRef.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={(e) => {
          if (!dragRef.current) return
          const dx = e.clientX - dragRef.current.x
          const dy = e.clientY - dragRef.current.y
          dragRef.current = { x: e.clientX, y: e.clientY }
          yawRef.current -= dx * 0.004
          pitchRef.current = Math.max(-1.1, Math.min(1.1, pitchRef.current + dy * 0.004))
        }}
        onPointerUp={() => {
          dragRef.current = null
        }}
      />
      <div className="absolute top-20 right-4 z-30 flex items-center gap-1.5 ct-ceramic rounded-[14px] p-1.5">
        <button
          type="button"
          onClick={() => nudge(-0.2, 0)}
          aria-label="Look left"
          className="ct-focus-ring ct-target flex items-center justify-center rounded-[10px] text-[#EEF1F3] hover:bg-white/10 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => nudge(0, 0.15)}
          aria-label="Look up"
          className="ct-focus-ring ct-target flex items-center justify-center rounded-[10px] text-[#EEF1F3] hover:bg-white/10 cursor-pointer"
        >
          <ArrowUp className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => nudge(0, -0.15)}
          aria-label="Look down"
          className="ct-focus-ring ct-target flex items-center justify-center rounded-[10px] text-[#EEF1F3] hover:bg-white/10 cursor-pointer"
        >
          <ArrowDown className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => nudge(0.2, 0)}
          aria-label="Look right"
          className="ct-focus-ring ct-target flex items-center justify-center rounded-[10px] text-[#EEF1F3] hover:bg-white/10 cursor-pointer"
        >
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={resetView}
          aria-label="Reset view"
          className="ct-focus-ring ct-target flex items-center justify-center rounded-[10px] text-[#EEF1F3] hover:bg-white/10 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
