import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'

const SHOT_DIR = path.resolve(process.cwd(), '../docs/screenshots')
fs.mkdirSync(SHOT_DIR, { recursive: true })

const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'devtoken'

async function ensureFixtureLiftLink(request: import('@playwright/test').APIRequestContext) {
  const lastNodeId = 'blockA_g_path01:0000'

  const existingLinks = await request
    .get('/api/admin/links', {
      headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
    })
    .then((r) => r.json())

  const already = existingLinks.find(
    (l: { kind: string; path_a: string; path_b: string }) =>
      l.kind === 'lift' &&
      ((l.path_a === 'blockA_g_path01' && l.path_b === 'blockA_f1_path01') ||
        (l.path_b === 'blockA_g_path01' && l.path_a === 'blockA_f1_path01')),
  )

  let createdId: number | null = null
  if (!already) {
    const res = await request.post('/api/admin/links', {
      headers: {
        Authorization: `Bearer ${ADMIN_TOKEN}`,
        'Content-Type': 'application/json',
      },
      data: {
        kind: 'lift',
        path_a: 'blockA_g_path01',
        s_a: 0.0,
        path_b: 'blockA_f1_path01',
        s_b: 0.0,
        status: 'confirmed',
        label: 'Lift to Floor 1',
      },
    })
    expect(res.ok()).toBeTruthy()
    const created = await res.json()
    createdId = created.id ?? null
  }

  return { lastNodeId, createdId }
}

async function cleanupFixtureLiftLink(
  request: import('@playwright/test').APIRequestContext,
  createdId: number | null,
) {
  if (createdId == null) return
  await request.delete(`/api/admin/links/${createdId}`, {
    headers: { Authorization: `Bearer ${ADMIN_TOKEN}` },
  })
}

test.describe('Phase 13: Lift call buttons and door animation', () => {
  let lobbyNodeId = 'blockA_g_path02:0025'
  let createdLinkId: number | null = null

  test.beforeAll(async ({ request }) => {
    const res = await ensureFixtureLiftLink(request)
    lobbyNodeId = res.lastNodeId
    createdLinkId = res.createdId
  })

  test.afterAll(async ({ request }) => {
    await cleanupFixtureLiftLink(request, createdLinkId)
  })

  test('lift transition lifecycle: doors close ~700ms, node swaps while closed, doors open and overlay removed', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/v/${lobbyNodeId}?perf=1`, { waitUntil: 'networkidle' })

    const plate = page.getByTestId('lift-call-plate')
    await expect(plate).toBeVisible()

    const upBtn = page.getByTestId('lift-call-up')
    await expect(upBtn).toBeEnabled()
    await upBtn.click()

    const overlay = page.getByTestId('lift-transition-overlay')
    await expect(overlay).toBeVisible()

    // At ~700ms doors should be closed (or waiting) and node should have swapped while closed
    await page.waitForTimeout(720)
    const phaseAt700 = await overlay.getAttribute('data-phase')
    expect(['closed', 'waiting']).toContain(phaseAt700)
    await expect(page).toHaveURL(/\/v\/blockA_f1_path01(:|%3A)0000/, { timeout: 2000 })

    // Overlay should be removed at the end of the transition (~2.6s)
    await expect(overlay).toBeHidden({ timeout: 4500 })
    await expect(page.getByTestId('lift-transition-overlay')).toHaveCount(0)
  })

  test('Esc skips the lift transition immediately', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/v/${lobbyNodeId}`, { waitUntil: 'networkidle' })
    await page.getByTestId('lift-call-up').click()
    const overlay = page.getByTestId('lift-transition-overlay')
    await expect(overlay).toBeVisible()

    await page.waitForTimeout(200)
    await page.keyboard.press('Escape')

    await expect(overlay).toBeHidden({ timeout: 1000 })
    await expect(page).toHaveURL(/\/v\/blockA_f1_path01(:|%3A)0000/, { timeout: 1000 })
  })

  test('prefers-reduced-motion shows caption and no doors', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/v/${lobbyNodeId}`, { waitUntil: 'networkidle' })

    await page.getByTestId('lift-call-up').click()
    await expect(page.getByTestId('lift-reduced-caption')).toBeVisible()
    await expect(page.getByTestId('lift-door-left')).toHaveCount(0)
    await expect(page.getByTestId('lift-reduced-caption')).toBeHidden({ timeout: 2000 })
    await expect(page).toHaveURL(/\/v\/blockA_f1_path01(:|%3A)0000/)
  })

  test('lift call plate is absent away from a lift', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto('/v/outdoor_na_path01:0000', { waitUntil: 'networkidle' })
    await expect(page.locator('canvas').first()).toBeVisible()
    await expect(page.getByTestId('lift-call-plate')).toHaveCount(0)
  })

  test('axe-core has no serious or critical violations with lift call plate open', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/v/${lobbyNodeId}`, { waitUntil: 'networkidle' })
    await expect(page.getByTestId('lift-call-plate')).toBeVisible()

    const allFloorsBtn = page.getByRole('button', { name: 'All floors' })
    if ((await allFloorsBtn.count()) > 0) {
      await allFloorsBtn.click()
      await expect(page.getByTestId('all-floors-list')).toBeVisible()
    }

    const axe = await new AxeBuilder({ page }).exclude('.leaflet-container').analyze()
    expect(
      axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
    ).toEqual([])
  })

  test('4x CPU throttling: zero long tasks over 100ms during lift transition', async ({
    page,
    context,
  }) => {
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })

    await page.setViewportSize({ width: 1440, height: 900 })
    await page.goto(`/v/${lobbyNodeId}?perf=1`, { waitUntil: 'networkidle' })

    await page.evaluate(() => {
      ;(window as unknown as { __liftLongTasks: number }).__liftLongTasks = 0
      const obs = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.duration > 100) {
            ;(window as unknown as { __liftLongTasks: number }).__liftLongTasks += 1
          }
        }
      })
      obs.observe({ type: 'longtask', buffered: false })
    })

    await page.getByTestId('lift-call-up').click()
    await expect(page.getByTestId('lift-transition-overlay')).toBeVisible()
    await expect(page.getByTestId('lift-transition-overlay')).toBeHidden({ timeout: 5000 })

    const longTasks = await page.evaluate(
      () => (window as unknown as { __liftLongTasks: number }).__liftLongTasks,
    )
    expect(longTasks).toBe(0)
  })

  test('capture lift transition screenshots at 0, 350, 700, 1400, 2300, 3000 ms for 390x844 and 1440x900', async ({
    page,
  }) => {
    const times = [0, 350, 700, 1400, 2300, 3000]
    const viewports = [
      { name: '390x844', width: 390, height: 844 },
      { name: '1440x900', width: 1440, height: 900 },
    ]

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height })
      await page.goto(`/v/${lobbyNodeId}`, { waitUntil: 'networkidle' })
      await expect(page.getByTestId('lift-call-plate')).toBeVisible()

      await page.getByTestId('lift-call-up').click()
      const t0 = Date.now()
      for (const ms of times) {
        const waitMs = ms - (Date.now() - t0)
        if (waitMs > 0) await page.waitForTimeout(waitMs)
        await page.screenshot({ path: path.join(SHOT_DIR, `lift_${ms}_${vp.name}.png`) })
      }
      await expect(page.getByTestId('lift-transition-overlay')).toBeHidden({ timeout: 3000 })
    }
  })
})
