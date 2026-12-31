import { expect, test } from '@playwright/test'

test('Phase 10 CDP performance: 4x CPU, 9 Mbps, 10s hold forward on block23_f4_path11', async ({
  page,
  context,
}) => {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 40,
    downloadThroughput: (9 * 1024 * 1024) / 8,
    uploadThroughput: (2 * 1024 * 1024) / 8,
  })

  await page.goto('/v/block23_f4_path11:0000?perf=1', { waitUntil: 'networkidle' })
  await expect(page.locator('canvas').first()).toBeVisible()

  const fwd = page.locator('button[aria-label^="Toward "]').first()
  await fwd.dispatchEvent('pointerdown')
  await page.waitForTimeout(10000)
  await fwd.dispatchEvent('pointerup')

  const perf = await page.evaluate(() => (window as unknown as { __perf: Record<string, number | null> }).__perf)
  console.log('PERF_AFTER:', JSON.stringify(perf))
  expect(perf).toBeTruthy()
  expect(perf.drawnFps as number).toBeGreaterThanOrEqual(24)
  expect(perf.frameGapP95Ms as number).toBeLessThanOrEqual(120)
  expect(perf.stallsOver300ms as number).toBe(0)
  expect(perf.longTasksOver100ms as number).toBeLessThanOrEqual(1)
  if (perf.jsHeapMb !== null) {
    expect(perf.jsHeapMb).toBeLessThanOrEqual(300)
  }
  expect(perf.cacheMb as number).toBeLessThanOrEqual(96)
})
