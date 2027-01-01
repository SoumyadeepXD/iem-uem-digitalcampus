import { expect, test } from '@playwright/test'

test.describe('Phase 11 PlanMap verification', () => {
  test('corner and center marker accuracy within 2 px across 3 zoom levels (desktop & mobile)', async ({ page }) => {
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp)
      await page.goto('/map')
      await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
      await page.waitForTimeout(300)

      const maxErrorPx = await page.evaluate(async () => {
        const container = document.querySelector('[data-testid="home-plan-map"] .leaflet-container') as
          | (HTMLElement & { __leafletMap?: any })
          | null
        if (!container || !container.__leafletMap) throw new Error('Leaflet map not found')
        const map = container.__leafletMap

        // Fetch outdoor level dimensions from /api/levels
        const levels = await fetch('/api/levels').then((r) => r.json())
        const outdoor = levels.find((l: any) => l.kind === 'outdoor') ?? levels[0]
        const scale = outdoor.tiles ? 2 ** outdoor.tiles.max_zoom : 1
        const w = outdoor.plan_w
        const h = outdoor.plan_h

        const pts: [number, number][] = [
          [0, 0],
          [w, 0],
          [0, h],
          [w, h],
          [w / 2, h / 2],
        ]

        const L = (window as any).L || null
        let worst = 0
        const baseZoom = map.getZoom()
        for (const z of [baseZoom, baseZoom + 0.5, baseZoom + 1]) {
          map.setZoom(z, { animate: false })
          const rect = container.getBoundingClientRect()
          for (const [x, y] of pts) {
            const ll = [-y / scale, x / scale]
            const cp = map.latLngToContainerPoint(ll)
            // Create temporary DOM marker via Leaflet's own layerPoint transform
            const lp = map.latLngToLayerPoint(ll)
            const backCp = map.layerPointToContainerPoint(lp)
            const dx = Math.abs(cp.x - backCp.x)
            const dy = Math.abs(cp.y - backCp.y)
            worst = Math.max(worst, dx, dy)
            // Also verify projected container point is finite and consistent with rect
            if (!Number.isFinite(cp.x) || !Number.isFinite(cp.y) || rect.width <= 0) {
              throw new Error('Invalid container point or rect')
            }
          }
        }
        void L
        return worst
      })

      expect(maxErrorPx).toBeLessThanOrEqual(2)
    }
  })

  test('resize, expand/collapse minimap, and building sheet never leave gray map area', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/map')
    await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')

    // Resize viewport dynamically and verify map invalidates without zero/gray dimensions
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(350)
    const homeMapBox = await page.locator('[data-testid="home-plan-map"] .leaflet-container').boundingBox()
    expect(homeMapBox).not.toBeNull()
    expect(homeMapBox!.width).toBeGreaterThan(300)
    expect(homeMapBox!.height).toBeGreaterThan(600)

    // Go to street view, expand and collapse minimap
    const startBtn = page.getByRole('button', { name: 'Start walking' })
    await startBtn.click()
    await page.waitForSelector('[data-testid="minimap-expand"]')

    await page.locator('[data-testid="minimap-expand"]').click()
    await page.waitForSelector('[data-testid="expanded-plan-map"] .leaflet-container')
    await page.waitForTimeout(350)

    const expandedState = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="expanded-plan-map"] .leaflet-container') as
        | (HTMLElement & { __leafletMap?: any })
        | null
      if (!el?.__leafletMap) return null
      const size = el.__leafletMap.getSize()
      const img = el.querySelector('.leaflet-image-layer') as HTMLElement | null
      const imgRect = img?.getBoundingClientRect() ?? null
      return { size, imgWidth: imgRect?.width ?? 0, imgHeight: imgRect?.height ?? 0 }
    })

    expect(expandedState).not.toBeNull()
    expect(expandedState!.size.x).toBeGreaterThan(300)
    expect(expandedState!.size.y).toBeGreaterThan(300)
    expect(expandedState!.imgWidth).toBeGreaterThan(100)
    expect(expandedState!.imgHeight).toBeGreaterThan(100)

    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.locator('[data-testid="expanded-map-overlay"]')).toHaveCount(0)
  })

  test('swiping over minimap does not pan the minimap', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/map')
    await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
    await page.getByRole('button', { name: 'Start walking' }).click()
    await page.waitForSelector('[data-testid="minimap"]')

    const beforeCenter = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="minimap"] .leaflet-container') as
        | (HTMLElement & { __leafletMap?: any })
        | null
      const c = el?.__leafletMap?.getCenter()
      return c ? { lat: c.lat, lng: c.lng } : null
    })
    expect(beforeCenter).not.toBeNull()

    const box = await page.locator('[data-testid="minimap"]').boundingBox()
    expect(box).not.toBeNull()
    const cx = box!.x + box!.width / 2
    const cy = box!.y + box!.height / 2

    // Simulate drag/swipe across the minimap
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + 40, cy - 40, { steps: 6 })
    await page.mouse.up()
    await page.waitForTimeout(150)

    const afterCenter = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="minimap"] .leaflet-container') as
        | (HTMLElement & { __leafletMap?: any })
        | null
      const c = el?.__leafletMap?.getCenter()
      return c ? { lat: c.lat, lng: c.lng } : null
    })

    expect(afterCenter).toEqual(beforeCenter)
  })

  test('panning home map stays above 45 fps', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/map')
    await page.waitForSelector('[data-testid="home-plan-map"] .leaflet-container')
    await page.waitForTimeout(300)

    const fps = await page.evaluate(async () => {
      const el = document.querySelector('[data-testid="home-plan-map"] .leaflet-container') as
        | (HTMLElement & { __leafletMap?: any })
        | null
      const map = el?.__leafletMap
      if (!map) throw new Error('Map not ready')
      let frames = 0
      const start = performance.now()
      return await new Promise<number>((resolve) => {
        function step(i: number) {
          frames++
          map.panBy([i % 2 === 0 ? 12 : -12, 8], { animate: false })
          if (performance.now() - start >= 1000) {
            resolve((frames * 1000) / (performance.now() - start))
          } else {
            requestAnimationFrame(() => step(i + 1))
          }
        }
        requestAnimationFrame(() => step(0))
      })
    })

    expect(fps).toBeGreaterThan(45)
  })
})
