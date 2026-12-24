import { expect, test } from '@playwright/test'

test.describe('CampusTwin smoke suite', () => {
  test('home loads and enters street view', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('CampusTwin').first()).toBeVisible()
    await page.getByRole('button', { name: 'Start walking' }).click()
    await expect(page).toHaveURL(/\/v\/outdoor_na_path01(:|%3A)0000/)
    await expect(page.getByLabel('Campus home')).toBeVisible()
  })

  test('walk 10 steps and turn around via T', async ({ page }) => {
    await page.goto('/v/outdoor_na_path01:0000')
    await expect(page.getByLabel('Campus home')).toBeVisible()
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press('ArrowUp')
      await page.waitForTimeout(40)
    }
    await expect(page).toHaveURL(/\/v\/outdoor_na_path01(:|%3A)0010/)
    // Turn around onto twin via T
    await page.keyboard.press('t')
    await expect(page).toHaveURL(/\/v\/outdoor_na_path01_rev(:|%3A)/)
  })

  test('enter building via side-panel button', async ({ page }) => {
    // At end of outdoor_na_path04 (Block A Entrance = idx 0023)
    await page.goto('/v/outdoor_na_path04:0023')
    await page.getByRole('button', { name: /Enter Block A/i }).click()
    await expect(page).toHaveURL(/\/v\/blockA_g_path01(:|%3A)0000/)
  })

  test('search, navigate, and auto-walk to arrival', async ({ page }) => {
    await page.goto('/v/outdoor_na_path04:0023')
    await expect(page.getByLabel('Campus home')).toBeVisible()

    await page.getByRole('button', { name: 'Search places' }).click()
    await page.getByPlaceholder('Search places, labs, halls…').fill('lab')
    await page.getByRole('option', { name: /Block A Lab 101/i }).click()
    await page.getByRole('button', { name: 'Navigate here' }).click()

    await page.getByRole('button', { name: 'Auto-walk' }).click()
    await expect(page.getByText('You have arrived').first()).toBeVisible({ timeout: 25000 })
  })

  test('admin login rejects a bad token', async ({ page }) => {
    await page.goto('/admin')
    await page.getByLabel('Admin token').fill('bad-token')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText(/401/)).toBeVisible()
  })
})
