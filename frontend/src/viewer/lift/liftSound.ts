const SOUND_KEY = 'ct_lift_sound'
let sharedCtx: AudioContext | null = null

export function isLiftSoundEnabled(): boolean {
  try {
    return sessionStorage.getItem(SOUND_KEY) === '1'
  } catch {
    return false
  }
}

export function setLiftSoundEnabled(enabled: boolean): void {
  try {
    sessionStorage.setItem(SOUND_KEY, enabled ? '1' : '0')
  } catch {
    // ignore
  }
}

export function unlockLiftAudio(): void {
  if (!isLiftSoundEnabled() || typeof window === 'undefined') return
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return
  if (!sharedCtx) sharedCtx = new Ctor()
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume().catch(() => {})
  }
}

export function playLiftDing(): void {
  if (!isLiftSoundEnabled() || typeof window === 'undefined') return
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return
  if (!sharedCtx) sharedCtx = new Ctor()
  const ctx = sharedCtx
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {})
  }

  const now = ctx.currentTime
  const playTone = (freq: number, start: number, dur: number) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, start)
    gain.gain.setValueAtTime(0.12, start)
    gain.gain.exponentialRampToValueAtTime(0.001, start + dur)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(start)
    osc.stop(start + dur)
  }

  playTone(880, now, 0.35)
  playTone(660, now + 0.35, 0.35)
}
