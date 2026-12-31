import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOT_DIR = '/tmp/phase12_screenshots'
fs.mkdirSync(SHOT_DIR, { recursive: true })

test.describe('Phase 12 UI redesign & accessibility', () => {
  test('screenshots across viewports and axe-core checks', async ({ page }) => {
    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '844x390', width: 844, height: 390 },
      { name: '1440x900', width: 1440, height: 900 },
    ]

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto('/')
      await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
      await page.waitForTimeout(250)
      await page.screenshot({ path: path.join(SHOT_DIR, `home_${vp.name}.png`) })

      if (vp.name === '1440x900') {
        const homeAxe = await new AxeBuilder({ page })
          .exclude('.leaflet-container')
          .analyze()
        const serious = homeAxe.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        )
        expect(serious).toEqual([])
      }

      // Open viewer
      await page.getByRole('button', { name: 'Start walking' }).click()
      await page.waitForSelector('[data-testid="floor-plate"]')
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(SHOT_DIR, `viewer_${vp.name}.png`) })

      if (vp.name === '1440x900') {
        const viewerAxe = await new AxeBuilder({ page })
          .exclude('.leaflet-container')
          .analyze()
        const serious = viewerAxe.violations.filter(
          (v) => v.impact === 'serious' || v.impact === 'critical',
        )
        expect(serious).toEqual([])

        // Help overlay
        await page.getByTestId('viewer-help-btn').click()
        await page.waitForSelector('[data-testid="help-overlay"]')
        await page.screenshot({ path: path.join(SHOT_DIR, `help_${vp.name}.png`) })
        const helpAxe = await new AxeBuilder({ page })
          .exclude('.leaflet-container')
          .analyze()
        expect(
          helpAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
        ).toEqual([])
        await page.keyboard.press('Escape')

        // Search empty state
        await page.getByTestId('viewer-search-btn').click()
        await page.waitForSelector('[data-testid="search-sheet"]')
        await page.locator('[data-testid="search-bar"] input').fill('zzzzzz_nonexistent')
        await page.waitForSelector('[data-testid="search-empty"]')
        await page.screenshot({ path: path.join(SHOT_DIR, `search_empty_${vp.name}.png`) })
        await page.keyboard.press('Escape')
      }
    }
  })

  test('keyboard-only search, directions, and start walkthrough + 4x CPU responsiveness', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/v/block23_f4_path11:0005')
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
    await page.keyboard.type('BLOCK23')
    await page.waitForSelector('[data-testid="search-results"] button')
    await page.keyboard.press('Enter')
    await page.waitForSelector('[data-testid="place-sheet"]')
    await page.screenshot({ path: path.join(SHOT_DIR, 'place_sheet_1440x900.png') })

    const placeAxe = await new AxeBuilder({ page })
      .exclude('.leaflet-container')
      .analyze()
    expect(
      placeAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])

    await page.getByRole('button', { name: 'Directions' }).click()
    await page.waitForSelector('[data-testid="route-sheet"]')
    await page.screenshot({ path: path.join(SHOT_DIR, 'directions_sheet_1440x900.png') })

    const routeAxe = await new AxeBuilder({ page })
      .exclude('.leaflet-container')
      .analyze()
    expect(
      routeAxe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])

    await page.getByRole('button', { name: 'Start walkthrough' }).click()
    await page.waitForSelector('[data-testid="route-banner"]')
    await page.screenshot({ path: path.join(SHOT_DIR, 'autowalk_banner_1440x900.png') })
  })
})
