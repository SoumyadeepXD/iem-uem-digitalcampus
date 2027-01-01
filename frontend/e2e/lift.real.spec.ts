import { expect, test } from '@playwright/test'

test('Real DB: lift plate appears at block23_g_path11:0000 with Up only', async ({ page }) => {
  const probe = await page.request.get('/api/paths/block23_g_path11')
  test.skip(
    !probe.ok(),
    'Real DB path block23_g_path11 is not published yet; run against real DB once published.',
  )

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/v/block23_g_path11:0000', { waitUntil: 'networkidle' })

  const plate = page.getByTestId('lift-call-plate')
  await expect(plate).toBeVisible()
  await expect(page.getByTestId('lift-call-up')).toBeEnabled()
  await expect(page.getByTestId('lift-call-down')).toBeDisabled()
})
