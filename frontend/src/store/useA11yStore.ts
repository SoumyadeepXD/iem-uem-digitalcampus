import { create } from 'zustand'
import { isLiftSoundEnabled, setLiftSoundEnabled } from '../viewer/lift/liftSound'

export type TextSize = 'normal' | 'large' | 'xl'
export type ContrastMode = 'standard' | 'high'
export type WalkControlMode = 'hold' | 'tap'

export interface A11ySettings {
  textSize: TextSize
  contrast: ContrastMode
  reduceMotion: boolean
  biggerButtons: boolean
  walkMode: WalkControlMode
  walkButtons: boolean
  speakChanges: boolean
  liftSounds: boolean
  videoSound: boolean
}

export const A11Y_STORAGE_KEY = 'ct_a11y_v1'

export function getOsReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function getDefaultA11ySettings(): A11ySettings {
  return {
    textSize: 'normal',
    contrast: 'standard',
    reduceMotion: getOsReducedMotion(),
    biggerButtons: false,
    walkMode: 'hold',
    walkButtons: false,
    speakChanges: false,
    liftSounds: isLiftSoundEnabled(),
    videoSound: false,
  }
}

export function loadA11ySettings(): A11ySettings {
  const defaults = getDefaultA11ySettings()
  try {
    const raw = localStorage.getItem(A11Y_STORAGE_KEY)
    if (!raw) return defaults
    const parsed = JSON.parse(raw) as Partial<A11ySettings>
    return {
      textSize:
        parsed.textSize === 'large' || parsed.textSize === 'xl' ? parsed.textSize : 'normal',
      contrast: parsed.contrast === 'high' ? 'high' : 'standard',
      reduceMotion:
        typeof parsed.reduceMotion === 'boolean' ? parsed.reduceMotion : defaults.reduceMotion,
      biggerButtons: Boolean(parsed.biggerButtons),
      walkMode: parsed.walkMode === 'tap' ? 'tap' : 'hold',
      walkButtons: Boolean(parsed.walkButtons),
      speakChanges: Boolean(parsed.speakChanges),
      liftSounds:
        typeof parsed.liftSounds === 'boolean' ? parsed.liftSounds : defaults.liftSounds,
      videoSound: Boolean(parsed.videoSound),
    }
  } catch {
    return defaults
  }
}

export function persistA11ySettings(settings: A11ySettings): void {
  try {
    localStorage.setItem(A11Y_STORAGE_KEY, JSON.stringify(settings))
  } catch {
    // fallback to in-memory only
  }
}

export function textScaleForSize(size: TextSize): number {
  if (size === 'xl') return 1.5
  if (size === 'large') return 1.25
  return 1
}

export function applyA11yToDom(settings: A11ySettings): void {
  setLiftSoundEnabled(settings.liftSounds)
  if (typeof document === 'undefined') return
  const d = document.documentElement
  d.style.setProperty('--text-scale', String(textScaleForSize(settings.textSize)))
  d.setAttribute('data-text-size', settings.textSize)
  if (settings.contrast === 'high') {
    d.setAttribute('data-high-contrast', '1')
  } else {
    d.removeAttribute('data-high-contrast')
  }
  if (settings.reduceMotion) {
    d.setAttribute('data-reduce-motion', '1')
  } else {
    d.removeAttribute('data-reduce-motion')
  }
  if (settings.biggerButtons) {
    d.setAttribute('data-bigger-buttons', '1')
  } else {
    d.removeAttribute('data-bigger-buttons')
  }
}

interface A11yStore extends A11ySettings {
  sheetOpen: boolean
  setSheetOpen: (open: boolean) => void
  update: (patch: Partial<A11ySettings>) => void
  resetToDefaults: () => void
}

const initial = loadA11ySettings()
applyA11yToDom(initial)

export const useA11yStore = create<A11yStore>((set, get) => ({
  ...initial,
  sheetOpen: false,
  setSheetOpen: (open) => set({ sheetOpen: open }),
  update: (patch) => {
    const next: A11ySettings = {
      textSize: patch.textSize ?? get().textSize,
      contrast: patch.contrast ?? get().contrast,
      reduceMotion: patch.reduceMotion ?? get().reduceMotion,
      biggerButtons: patch.biggerButtons ?? get().biggerButtons,
      walkMode: patch.walkMode ?? get().walkMode,
      walkButtons: patch.walkButtons ?? get().walkButtons,
      speakChanges: patch.speakChanges ?? get().speakChanges,
      liftSounds: patch.liftSounds ?? get().liftSounds,
      videoSound: patch.videoSound ?? get().videoSound,
    }
    applyA11yToDom(next)
    persistA11ySettings(next)
    set(next)
  },
  resetToDefaults: () => {
    const def = { ...getDefaultA11ySettings(), liftSounds: false }
    applyA11yToDom(def)
    persistA11ySettings(def)
    set(def)
  },
}))
