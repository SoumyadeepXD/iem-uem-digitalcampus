import { describe, expect, it, vi } from 'vitest'
import { isEquirectangular } from '../home/EquirectVideoPlayer'
import { resolveBuildingEntryNode } from '../home/entryNodes'
import {
  getDefaultA11ySettings,
  loadA11ySettings,
  persistA11ySettings,
  textScaleForSize,
} from '../store/useA11yStore'
import { buildDescribeViewSentence } from '../viewer/describeView'

describe('Phase 15 accessibility settings', () => {
  it('defaults to normal/standard and reads OS reduced motion', () => {
    vi.stubGlobal('window', {
      matchMedia: vi.fn().mockReturnValue({ matches: true }),
    })
    const def = getDefaultA11ySettings()
    expect(def.textSize).toBe('normal')
    expect(def.contrast).toBe('standard')
    expect(def.reduceMotion).toBe(true)
    expect(textScaleForSize('normal')).toBe(1)
    expect(textScaleForSize('large')).toBe(1.25)
    expect(textScaleForSize('xl')).toBe(1.5)
    vi.unstubAllGlobals()
  })

  it('persists and reloads settings from localStorage', () => {
    const store: Record<string, string> = {}
    const origLS = globalThis.localStorage
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: (k: string) => store[k] ?? null,
        setItem: (k: string, v: string) => {
          store[k] = v
        },
      },
      configurable: true,
    })

    const next = {
      ...getDefaultA11ySettings(),
      textSize: 'xl' as const,
      contrast: 'high' as const,
      walkMode: 'tap' as const,
    }
    persistA11ySettings(next)
    const loaded = loadA11ySettings()
    expect(loaded.textSize).toBe('xl')
    expect(loaded.contrast).toBe('high')
    expect(loaded.walkMode).toBe('tap')

    Object.defineProperty(globalThis, 'localStorage', { value: origLS, configurable: true })
  })
})

describe('isEquirectangular', () => {
  it('detects 2:1 aspect ratio within 2% and explicit equirect projection', () => {
    expect(isEquirectangular(3840, 1920)).toBe(true)
    expect(isEquirectangular(3840, 1900)).toBe(true)
    expect(isEquirectangular(1920, 1080)).toBe(false)
    expect(isEquirectangular(1920, 1080, 'equirect')).toBe(true)
  })
})

describe('buildDescribeViewSentence', () => {
  it('summarizes floor, wing/place, and nearby moves', () => {
    const text = buildDescribeViewSentence({
      zone: 'block23',
      floor: 'f2',
      labelEnd: 'Left wing, corridor 2',
      moves: [
        { k: 'forward', to: 'p:0001', b: 0, label: '', rw: false, rel: 0, bucket: 'ahead' },
        {
          k: 'junction',
          to: 'block23_f2_path21:0000',
          b: 45,
          label: 'Toward 2.5 Biotechnology Lab',
          rw: false,
          rel: 45,
          bucket: 'right',
        },
        {
          k: 'lift',
          to: 'block23_f3_path01:0000',
          b: 180,
          label: 'Lift to floor 3',
          rw: false,
          rel: 180,
          bucket: 'behind',
        },
      ],
    })
    expect(text).toContain('Floor 2, left wing, corridor 2.')
    expect(text).toContain('Ahead on the right: 2.5 Biotechnology Lab.')
    expect(text).toContain('Lift behind you.')
  })
})

describe('resolveBuildingEntryNode', () => {
  it('uses Building entry_path_id for B1 and defaults to block1_g / block23_g', () => {
    const levels = [
      { id: 'block1_g', name: 'B1 G', kind: 'floor' as const, zone: 'block1', floor: 'g', order: 0, plan_url: null, plan_w: 100, plan_h: 100, m_per_px: 0.1, tiles: null, georef: null, schematic: true },
      { id: 'block23_g', name: 'B23 G', kind: 'floor' as const, zone: 'block23', floor: 'g', order: 0, plan_url: null, plan_w: 100, plan_h: 100, m_per_px: 0.1, tiles: null, georef: null, schematic: true },
    ]
    const buildings = [
      { id: 'block-1', name: 'Block 1', level_id: 'outdoor_na', polygon: [], entrance_link_ids: [], entrance_node_ids: [], floors: ['block1_g'], gallery: [], entry_path_id: 'block1_g_path02', entry_s_m: 3 },
      { id: 'block-23', name: 'Block 2 & 3', level_id: 'outdoor_na', polygon: [], entrance_link_ids: [], entrance_node_ids: [], floors: ['block23_g'], gallery: [] },
    ]
    expect(resolveBuildingEntryNode('b1', buildings, levels)).toBe('block1_g_path02:0003')
    expect(resolveBuildingEntryNode('b23', buildings, levels)).toBe('block23_g_path01:0000')
    expect(resolveBuildingEntryNode('b1', [], levels)).toBe('block1_g_path01:0000')
  })
})
