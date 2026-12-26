import { version } from './release'
import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'

async function checkAccessibility(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])).toEqual(
    [],
  )
}

test('the laptop and full workspace agree, including a late failure', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('200 OK')
  await checkAccessibility(page)
  await page.getByRole('button', { name: /Copy install command/ }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    `npm install -D 200ish@${version}`,
  )
  const fault = page.getByLabel('Preview failure page')
  await fault.selectOption('7')
  await expect(page.locator('.story h2')).toContainText('6,000 accounts')
  await expect(page.locator('.preview-counts')).toContainText('Missing4,000')
  await expect(page.locator('.preview-inspector')).toContainText('-32005')
  await page.getByRole('button', { name: 'Inspect request 8, page 01' }).click()
  await expect(page.locator('.preview-inspector')).toContainText('Req 08')
  await page.getByText('Apply fix').click()
  await expect(page.locator('.preview-counts')).toContainText('Missing0')
  await page.getByRole('link', { name: 'Open playground', exact: true }).click()
  await expect(page.getByLabel('Fail on page')).toHaveValue('7')
  await expect(page.locator('.badge')).toHaveText('Verified')
  await page.getByText('Focus view').click()
  await expect(page.locator('.masthead nav')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('.masthead nav')).toBeVisible()
  await page.getByRole('button', { name: 'Compare exports' }).click()
  await page.getByText('Retry just page 7 · Save 6 requests').click()
  await expect(page.locator('.cursor-steps span')).toHaveCount(11)
  await expect(page.locator('.cursor-option')).toContainText('11 requests · 10,000 unique IDs')
  await checkAccessibility(page)
})
test('the compact inspector, mobile menu and integration dialogs work on narrow screens', async ({
  page,
}) => {
  await page.goto('/')
  await page.getByText('Apply fix').waitFor()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 1024, 768, 661, 660, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    expect(await page.locator('.display').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
  }
  await checkAccessibility(page)
  await page.getByRole('button', { name: 'Inspect request 1, page 01' }).click()
  await expect(page.locator('.compact-result')).toContainText('1,000 accounts')
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await page.getByRole('link', { name: 'Integrations' }).click()
  await expect(page.locator('.site-head nav')).toBeHidden()
  for (const name of ['Codex', 'Claude Code', 'Other MCP clients', 'Node.js & CLI']) {
    await page.getByRole('button', { name, exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toBeVisible()
    expect(await dialog.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    if (name !== 'Node.js & CLI') {
      await expect(dialog.locator('.platform button[aria-pressed=true]')).toHaveText(
        name === 'Other MCP clients' ? 'JSON' : name,
      )
      expect(
        await dialog
          .locator('.brand-icon')
          .evaluateAll((images) => images.every((el) => (el as HTMLImageElement).naturalWidth > 0)),
      ).toBe(true)
    }
    await page.keyboard.press('Escape')
  }
})
test('each failure page exports the selected Node test and CLI commands', async ({ page }) => {
  await page.goto('/')
  for (const fault of [2, 3, 7]) {
    await page.getByLabel('Preview failure page').selectOption(String(fault))
    await page.getByRole('button', { name: 'Node.js & CLI' }).click()
    const download = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Download test' }).click()
    const artifact = await download
    expect(artifact.suggestedFilename()).toBe('200ish-page-' + fault + '.test.mjs')
    expect(await readFile(await artifact.path(), 'utf-8')).toContain('const faultPage = ' + fault)
    await page.getByRole('button', { name: 'CLI', exact: true }).click()
    await expect(page.locator('dialog')).toContainText('demo --page ' + fault)
    await page.keyboard.press('Escape')
  }
})

test('direct links land on integrations and trace generation follows the selected fault', async ({
  page,
}) => {
  await page.goto('/#integrate')
  await expect(page.locator('#integrate')).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Open navigation' }).click()
  await expect(page.getByRole('link', { name: 'Playground', exact: true })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeFocused()
  await page.goto('/playground#v=1&page=2&policy=keep')
  await page.getByRole('button', { name: 'Import trace' }).click()
  await expect(page.locator('dialog pre')).toContainText(
    'demo --case restart-cap --page 2 --trace broken.trace.json',
  )
})
