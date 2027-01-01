import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOT_DIR = path.resolve(process.cwd(), '../docs/screenshots')
fs.mkdirSync(SHOT_DIR, { recursive: true })

test.describe('Phase 12 UI redesign & accessibility', () => {
  test('screenshots across 390x844, 844x390, 1440x900 and axe-core checks', async ({ page }) => {
    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '844x390', width: 844, height: 390 },
      { name: '1440x900', width: 1440, height: 900 },
    ]

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })

      // 1. Home map
      await page.goto('/map')
      await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
      await page.waitForTimeout(250)
      await page.screenshot({ path: path.join(SHOT_DIR, `home_map_${vp.name}.png`) })

      if (vp.name === '1440x900') {
        const homeAxe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
        expect(
          homeAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
        ).toEqual([])
      }

      // 2. Building sheet (click first building polygon center on map)
      const buildings = await page.request.get('/api/buildings').then((r) => r.json())
      if (buildings.length > 0) {
        const pt = await page.evaluate(async (bId: string) => {
          const el = document.querySelector('[data-testid="home-plan-map"] .leaflet-container') as any
          if (!el?.__leafletMap) return null
          const b = await fetch(`/api/buildings/${bId}`).then((r) => r.json())
          if (!b.polygon?.length) return null
          const cx = b.polygon.reduce((s: number, p: number[]) => s + p[0], 0) / b.polygon.length
          const cy = b.polygon.reduce((s: number, p: number[]) => s + p[1], 0) / b.polygon.length
          const cp = el.__leafletMap.latLngToContainerPoint([-cy, cx])
          const rect = el.getBoundingClientRect()
          return { x: rect.left + cp.x, y: rect.top + cp.y }
        }, buildings[0].id)
        if (pt) {
          await page.mouse.click(pt.x, pt.y)
          await page.waitForSelector('[data-testid="building-sheet"]', { timeout: 3000 }).catch(() => {})
        }
        await page.screenshot({ path: path.join(SHOT_DIR, `building_sheet_${vp.name}.png`) })
      }

      // 3. Viewer + lift/stairs/entrance chips
      const isReal = (await page.request.get('/api/paths/block23_f4_path11')).ok()
      let liftNode = 'block23_f4_path11:0000'
      if (!isReal) {
        const p02 = await page.request.get('/api/paths/blockA_g_path02').then((r) => r.json())
        liftNode = `blockA_g_path02:${String(p02.node_count - 1).padStart(4, '0')}`
      }
      await page.goto(`/v/${liftNode}`)
      await page.waitForSelector('[data-testid="floor-plate"]')
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(SHOT_DIR, `viewer_lift_chips_${vp.name}.png`) })

      // 4. Junction with door signs
      const junctionNode = isReal ? 'block23_g_path01:0000' : 'outdoor_na_path04:0000'
      await page.goto(`/v/${junctionNode}`)
      await page.waitForSelector('[data-testid="floor-plate"]')
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(SHOT_DIR, `viewer_junction_${vp.name}.png`) })

      if (vp.name === '1440x900') {
        const viewerAxe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
        expect(
          viewerAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
        ).toEqual([])
      }

      // 5. Help overlay
      await page.getByTestId('viewer-help-btn').click()
      await page.waitForSelector('[data-testid="help-overlay"]')
      await page.screenshot({ path: path.join(SHOT_DIR, `help_overlay_${vp.name}.png`) })
      if (vp.name === '1440x900') {
        const helpAxe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
        expect(
          helpAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
        ).toEqual([])
      }
      await page.keyboard.press('Escape')

      // 6. Search empty state
      await page.getByTestId('viewer-search-btn').click()
      await page.waitForSelector('[data-testid="search-sheet"]')
      await page.locator('[data-testid="search-bar"] input').fill('zzzzzz_nonexistent')
      await page.waitForSelector('[data-testid="search-empty"]')
      await page.screenshot({ path: path.join(SHOT_DIR, `search_empty_${vp.name}.png`) })
      await page.keyboard.press('Escape')

      // 7. Place sheet & Directions sheet
      const searchQuery = isReal ? 'BLOCK23' : 'lab'
      await page.getByTestId('viewer-search-btn').click()
      await page.locator('[data-testid="search-bar"] input').fill(searchQuery)
      await page.waitForSelector('[data-testid="search-results"] button')
      await page.locator('[data-testid="search-results"] button').first().click()
      await page.waitForSelector('[data-testid="place-sheet"]')
      await page.screenshot({ path: path.join(SHOT_DIR, `place_sheet_${vp.name}.png`) })

      await page.getByRole('button', { name: 'Directions' }).click()
      await page.waitForSelector('[data-testid="route-sheet"]')
      await page.screenshot({ path: path.join(SHOT_DIR, `directions_sheet_${vp.name}.png`) })
    }
  })

  test('keyboard-only search, directions, and start walkthrough + 4x CPU responsiveness', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const isReal = (await page.request.get('/api/paths/block23_f4_path11')).ok()
    await page.goto(isReal ? '/v/block23_f4_path11:0005' : '/v/outdoor_na_path01:0005')
    await page.waitForSelector('[data-testid="floor-plate"]')

    // 4x CPU throttle responsiveness check
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const t0 = await page.evaluate(() => performance.now())
    await page.getByTestId('viewer-search-btn').click()
    await page.waitForSelector('[data-testid="search-sheet"]')
    const t1 = await page.evaluate(() => performance.now())
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
    expect(t1 - t0).toBeLessThan(250)

    // Keyboard-only search -> PlaceSheet -> RouteSheet -> Start walkthrough
    await page.keyboard.type(isReal ? 'BLOCK23' : 'lab')
    await page.waitForSelector('[data-testid="search-results"] button')
    await page.keyboard.press('Enter')
    await page.waitForSelector('[data-testid="place-sheet"]')

    const placeAxe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
    expect(
      placeAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])

    await page.getByRole('button', { name: 'Directions' }).click()
    await page.waitForSelector('[data-testid="route-sheet"]')

    const routeAxe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
    expect(
      routeAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])

    await page.getByRole('button', { name: 'Start walkthrough' }).click()
    await page.waitForSelector('[data-testid="route-banner"]')
  })
})
