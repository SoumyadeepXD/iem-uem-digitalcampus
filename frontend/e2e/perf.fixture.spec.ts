import { expect, test } from '@playwright/test'

test('Fixture CDP performance: deterministic motion metrics (headless)', async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 40,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (2 * 1024 * 1024) / 8,
  })

  await page.goto('/v/outdoor_na_path01:0000?perf=1', { waitUntil: 'networkidle' })
  await expect(page.locator('canvas').first()).toBeVisible()

  const fwd = page.getByTestId('walk-forward')
  for (let i = 0; i < 5; i++) {
    await fwd.click()
    await page.waitForTimeout(80)
  }

  const box = await fwd.boundingBox()
  expect(box).not.toBeNull()
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2)
  await page.mouse.down()
  await page.waitForTimeout(10000)

  const perf = await page.evaluate(
    () => (window as unknown as { __perf: Record<string, number | null> }).__perf,
  )
  await page.mouse.up()

  const { metrics } = await cdp.send('Performance.getMetrics')
  const jsHeapUsedBytes = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value ?? 0
  const cdpJsHeapMb = Math.round((jsHeapUsedBytes / (1024 * 1024)) * 10) / 10

  const pathMeta = await page.request.get('/api/paths/outdoor_na_path01').then((r) => r.json())
  const spacingM = pathMeta.spacing_m ?? 2.0
  const nominalFps = (perf.nominalFramesPerSec as number) || 1.0
  const walkSpeedMps = spacingM * nominalFps
  const maxHoldLimitMs = 1.5 * (spacingM / walkSpeedMps) * 1000

  console.log('PERF_FIXTURE:', JSON.stringify({ ...perf, cdpJsHeapMb, maxHoldLimitMs }))

  expect(perf).toBeTruthy()
  expect(perf.drawCallsPerSec as number).toBeGreaterThanOrEqual(30)
  expect(perf.distinctFramesPerSec as number).toBeGreaterThanOrEqual(0.9 * nominalFps)
  expect(perf.maxHoldMs as number).toBeLessThanOrEqual(maxHoldLimitMs)
  expect(perf.stallsOver300ms as number).toBe(0)
  expect(perf.warmTapLatencyP95Ms as number).toBeLessThanOrEqual(100)
  expect(cdpJsHeapMb).toBeLessThanOrEqual(300)
  expect(perf.cacheMb as number).toBeLessThanOrEqual(96)
})
