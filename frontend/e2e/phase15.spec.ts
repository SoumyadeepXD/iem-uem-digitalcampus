import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOT_DIR = path.resolve(process.cwd(), '../docs/screenshots')
fs.mkdirSync(SHOT_DIR, { recursive: true })

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'devtoken'

test.describe('Phase 15: Final experience & accessibility', () => {
  test('hero loads, Enter B1 lands on ground floor, and keyboard-only run from skip link works', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/', { waitUntil: 'networkidle' })

    await expect(page.getByRole('heading', { name: 'Walk the campus.' })).toBeVisible()
    await expect(page.getByTestId('enter-b1-btn')).toBeVisible()

    // Keyboard-only from skip link
    await page.keyboard.press('Tab')
    const focusedText = await page.evaluate(() => document.activeElement?.textContent?.trim())
    expect(focusedText).toBe('Skip to content')

    // Focus Enter B1 and activate with Enter
    await page.getByTestId('enter-b1-btn').focus()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/v\/(block1_g_path01|blockA_g_path01)(:|%3A)0000/, {
      timeout: 3000,
    })
  })

  test('hero respects reduced motion (poster and Play button when video present)', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto('/', { waitUntil: 'networkidle' })
    await expect(page.evaluate(() => document.documentElement.getAttribute('data-reduce-motion'))).resolves.toBe('1')
    const ext = await page.request.get('/api/exterior').then((r) => r.json())
    if (ext?.url) {
      await expect(page.getByTestId('hero-play-toggle')).toBeVisible()
      const paused = await page.getByTestId('hero-video').evaluate((v: HTMLVideoElement) => v.paused)
      expect(paused).toBe(true)
    }
  })

  test('accessibility panel toggles, XL text has no horizontal scroll at 390px, tap-to-walk, and describe view', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      ;(window as unknown as { __spoken: string[] }).__spoken = []
      const fakeSynth = {
        cancel: () => {},
        speak: (u: { text?: string }) => {
          ;(window as unknown as { __spoken: string[] }).__spoken.push(u?.text || '')
        },
      }
      Object.defineProperty(window, 'speechSynthesis', {
        value: fakeSynth,
        configurable: true,
      })
      ;(window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
        class {
          text: string
          constructor(t: string) {
            this.text = t
          }
        }
    })

    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/v/outdoor_na_path01:0000', { waitUntil: 'networkidle' })

    await page.getByTestId('a11y-open-btn').click()
    await expect(page.getByTestId('accessibility-sheet')).toBeVisible()

    // XL text -> --text-scale 1.5, computed font-size 24px, no horizontal scroll
    await page.getByTestId('a11y-text-xl').click()
    const xlCheck = await page.evaluate(() => ({
      scale: document.documentElement.style.getPropertyValue('--text-scale'),
      fontSize: getComputedStyle(document.documentElement).fontSize,
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }))
    expect(xlCheck.scale).toBe('1.5')
    expect(xlCheck.fontSize).toBe('24px')
    expect(xlCheck.overflow).toBe(false)

    // High contrast + tap-to-walk
    await page.getByTestId('a11y-contrast-high').click()
    await page.getByTestId('a11y-walk-tap').click()
    const hc = await page.evaluate(() => document.documentElement.getAttribute('data-high-contrast'))
    expect(hc).toBe('1')

    // Describe this view
    await page.getByTestId('a11y-describe-btn').click()
    const spoken = await page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken)
    expect(spoken.length).toBeGreaterThan(0)
    expect(spoken[0]).toContain('Outdoors')

    // Reset to normal text before closing for tap-to-walk check
    await page.getByTestId('a11y-text-normal').click()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('accessibility-sheet')).toBeHidden()

    // Tap-to-walk: single tap starts walking, second tap stops
    const startUrl = page.url()
    await page.getByTestId('walk-forward').click()
    await page.waitForTimeout(900)
    await page.getByTestId('walk-forward').click()
    expect(page.url()).not.toBe(startUrl)

    // Check minimum 44x44 target size on visible buttons in viewer
    const smallButtons = await page.evaluate(() => {
      const bad: string[] = []
      document.querySelectorAll('button, a').forEach((el) => {
        if (el.classList.contains('sr-only')) return
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) return
        if (r.width < 44 || r.height < 44) {
          bad.push(`${el.getAttribute('aria-label') || el.textContent?.trim()}: ${Math.round(r.width)}x${Math.round(r.height)}`)
        }
      })
      return bad
    })
    expect(smallButtons).toEqual([])
  })

  test('axe-core passes in Standard and High contrast on hero, viewer, map, and a11y sheet', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })

    // Hero (Standard)
    await page.goto('/', { waitUntil: 'networkidle' })
    let axe = await new AxeBuilder({ page }).analyze()
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([])

    // Map (Standard)
    await page.goto('/map', { waitUntil: 'networkidle' })
    await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
    axe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([])

    // Viewer + Accessibility sheet (High contrast)
    await page.goto('/v/outdoor_na_path01:0000', { waitUntil: 'networkidle' })
    await page.getByTestId('a11y-open-btn').click()
    await page.getByTestId('a11y-contrast-high').click()
    axe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
    expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([])
  })

  test('capture Phase 15 final_* screenshots across 390x844, 844x390, 1440x900', async ({
    page,
  }) => {
    test.setTimeout(90000)
    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '844x390', width: 844, height: 390 },
      { name: '1440x900', width: 1440, height: 900 },
    ]

    // Ensure a fixture lift link exists for lift_doors screenshot
    const existingLinks = await page.request
      .get('/api/admin/links', { headers: { Authorization: `Bearer ${ADMIN_TOKEN}` } })
      .then((r) => r.json())
    let createdLiftId: number | null = null
    if (
      !existingLinks.some(
        (l: { kind: string; path_a: string; path_b: string }) =>
          l.kind === 'lift' && l.path_a === 'blockA_g_path01' && l.path_b === 'blockA_f1_path01',
      )
    ) {
      const created = await page.request
        .post('/api/admin/links', {
          headers: { Authorization: `Bearer ${ADMIN_TOKEN}`, 'Content-Type': 'application/json' },
          data: {
            kind: 'lift',
            path_a: 'blockA_g_path01',
            s_a: 0,
            path_b: 'blockA_f1_path01',
            s_b: 0,
            status: 'confirmed',
            label: 'Lift to Floor 1',
          },
        })
        .then((r) => r.json())
      createdLiftId = created.id ?? null
    }

    try {
      for (const vp of viewports) {
        await page.setViewportSize({ width: vp.width, height: vp.height })

        // Hero default
        await page.goto('/', { waitUntil: 'networkidle' })
        await page.waitForTimeout(450)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_hero_video_${vp.name}.png`) })

        // Hero reduced motion
        await page.emulateMedia({ reducedMotion: 'reduce' })
        await page.reload({ waitUntil: 'networkidle' })
        await page.screenshot({ path: path.join(SHOT_DIR, `final_hero_reduced_${vp.name}.png`) })
        await page.emulateMedia({ reducedMotion: 'no-preference' })

        // Hero poster only (offline/blocked video shows poster)
        await page.route('**/*.mp4', (route) => route.abort())
        await page.reload({ waitUntil: 'networkidle' })
        await page.screenshot({ path: path.join(SHOT_DIR, `final_hero_poster_${vp.name}.png`) })
        await page.unroute('**/*.mp4')

        // Map
        await page.goto('/map', { waitUntil: 'networkidle' })
        await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
        await page.waitForTimeout(250)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_map_${vp.name}.png`) })

        // Viewer + Room sheet + Accessibility + High contrast + XL text
        await page.goto('/v/outdoor_na_path01:0000', { waitUntil: 'networkidle' })
        await page.waitForTimeout(300)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_viewer_${vp.name}.png`) })

        // Junction with door signs (path01 x path04 spur to Block A)
        await page.goto('/v/outdoor_na_path01:0038', { waitUntil: 'networkidle' })
        await page.waitForTimeout(250)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_junction_${vp.name}.png`) })

        // Room/Place sheet
        await page.getByTestId('viewer-search-btn').click()
        await page.getByRole('searchbox', { name: 'Search places' }).fill('lab')
        await page.waitForTimeout(300)
        const firstRes = page.getByTestId('search-sheet').getByRole('button', { name: /lab/i }).first()
        if ((await firstRes.count()) > 0) {
          await firstRes.click()
          await page.waitForTimeout(250)
          await page.screenshot({ path: path.join(SHOT_DIR, `final_room_sheet_${vp.name}.png`) })
          await page.keyboard.press('Escape')
        } else {
          await page.keyboard.press('Escape')
        }

        // Accessibility panel
        await page.getByTestId('a11y-open-btn').click()
        await page.waitForTimeout(200)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_accessibility_${vp.name}.png`) })

        // High contrast viewer
        await page.getByTestId('a11y-contrast-high').click()
        await page.keyboard.press('Escape')
        await page.waitForTimeout(200)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_high_contrast_${vp.name}.png`) })

        // Extra large text
        await page.getByTestId('a11y-open-btn').click()
        await page.getByTestId('a11y-contrast-standard').click()
        await page.getByTestId('a11y-text-xl').click()
        await page.keyboard.press('Escape')
        await page.waitForTimeout(200)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_extra_large_${vp.name}.png`) })

        // Reset a11y
        await page.getByTestId('a11y-open-btn').click()
        await page.getByTestId('a11y-reset-btn').click()
        await page.keyboard.press('Escape')

        // Lift doors mid-transition
        await page.goto('/v/blockA_g_path01:0000', { waitUntil: 'networkidle' })
        await page.getByTestId('lift-call-up').click()
        await page.waitForTimeout(700)
        await page.screenshot({ path: path.join(SHOT_DIR, `final_lift_doors_${vp.name}.png`) })
        await page.keyboard.press('Escape')
      }
    } finally {
      if (createdLiftId !== null) {
        await page.request.delete(`/api/admin/links/${createdLiftId}`, {
          headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
        })
      }
    }
  })
})
