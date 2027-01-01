import { expect, test } from '@playwright/test'

test.describe('CampusTwin smoke suite', () => {
  test('home loads and enters street view', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('CampusTwin').first()).toBeVisible()
    await page.getByRole('button', { name: 'Start walking' }).click()
    await expect(page).toHaveURL(/\/v\/.+(:|%3A)\d{4}/)
    await expect(page.getByLabel('Back to campus map')).toBeVisible()
  })

  test('walk 10 steps and turn around via T (when twin exists)', async ({ page }) => {
    const startRes = await page.request.get('/api/paths/outdoor_na_path01')
    const startNode = startRes.ok() ? 'outdoor_na_path01:0000' : 'block23_g_path01:0000'
    await page.goto(`/v/${startNode}`)
    await expect(page.getByLabel('Back to campus map')).toBeVisible()
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('ArrowUp')
      await page.waitForTimeout(40)
    }
    await expect(page).toHaveURL(/(:|%3A)0010/)
    if (startRes.ok()) {
      await page.keyboard.press('t')
      await expect(page).toHaveURL(/\/v\/outdoor_na_path01_rev(:|%3A)/)
    }
  })

  test('enter building via door sign / levels chip (fixture campus)', async ({ page }) => {
    const res = await page.request.get('/api/paths/outdoor_na_path04')
    test.skip(!res.ok(), 'Fixture-only path outdoor_na_path04 not present in active DB')
    const p04 = await res.json()
    const endIdx = String(p04.node_count - 1).padStart(4, '0')
    await page.goto(`/v/outdoor_na_path04:${endIdx}`)
    await page.getByRole('button', { name: /Enter Block A/i }).first().click()
    await expect(page).toHaveURL(/\/v\/blockA_g_path01(:|%3A)0000/)
  })

  test('search, navigate, and auto-walk to arrival', async ({ page }) => {
    const res04 = await page.request.get('/api/paths/outdoor_na_path04')
    const isFixture = res04.ok()
    let start = 'block23_f4_path11:0005'
    if (isFixture) {
      const p04 = await res04.json()
      start = `outdoor_na_path04:${String(p04.node_count - 1).padStart(4, '0')}`
    }
    const query = isFixture ? 'lab' : 'BLOCK23 F3'

    await page.goto(`/v/${start}`)
    await expect(page.getByLabel('Back to campus map')).toBeVisible()

    await page.getByTestId('viewer-search-btn').click()
    await page.getByPlaceholder('Search places, e.g. 4.5').fill(query)
    await page.locator('[data-testid="search-results"] button').first().click()
    await page.getByRole('button', { name: 'Directions' }).click()
    await page.getByRole('button', { name: 'Start walkthrough' }).click()
    await expect(page.getByTestId('route-banner')).toBeVisible()
  })

  test('unlinked room shows fallback message and Walk here still jumps', async ({ page }) => {
    const isFixture = (await page.request.get('/api/paths/outdoor_na_path04')).ok()
    const start = isFixture ? 'outdoor_na_path01:0000' : 'block23_g_path01:0000'
    const query = isFixture ? 'lab' : 'B2 4.5'

    await page.route('**/api/route?**', (route) =>
      route.fulfill({ status: 404, contentType: 'application/json', body: '{"detail":"no route"}' }),
    )

    await page.goto(`/v/${start}`)
    await expect(page.getByLabel('Back to campus map')).toBeVisible()

    await page.getByTestId('viewer-search-btn').click()
    await page.getByPlaceholder('Search places, e.g. 4.5').fill(query)
    await page.locator('[data-testid="search-results"] button').first().click()
    await page.getByRole('button', { name: 'Directions' }).click()
    await expect(
      page.getByText('No walking route to this room yet. Use Walk here to jump there.'),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Walk here' }).click()
    await expect(page).toHaveURL(/\/v\/.+(:|%3A)\d{4}/)
  })

  test('admin login rejects a bad token', async ({ page }) => {
    await page.goto('/admin')
    await page.getByLabel('Admin token').fill('bad-token')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText(/401/)).toBeVisible()
  })
})
