import { version } from './release'
import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { pathToFileURL } from 'node:url'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).first()
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])).toEqual(
    [],
  )
}

test('quick tour follows the selected page, opens matching rows and applies the fix', async ({
  page,
}) => {
  await page.goto('/playground')
  await page.getByLabel('Fail on page').selectOption('7')
  await button(page, 'Quick tour').click()
  await expect(page.locator('dialog')).toContainText('Page 07')
  await accessible(page)
  await button(page, 'Follow the retry').click()
  await expect(page.locator('dialog')).toContainText('Row 6,001')
  await button(page, 'Inspect rows').click()
  await expect(page.getByText('Matching rows')).toBeVisible()
  await button(page, 'Quick tour').click()
  await button(page, '03 · The fix').click()
  await expect(page.locator('dialog')).toContainText('6,000 unique IDs')
  await expect(page.locator('.tour-pages .twice')).toHaveCount(4)
  await accessible(page)
  await button(page, 'Try the fix').click()
  await expect(page.locator('.badge')).toHaveText('Verified')
  await expect(page.getByLabel('Fail on page')).toHaveValue('7')
})
test('agent setup works offline with copyable commands and scenario-specific tasks', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto(pathToFileURL('web-dist/200ish.html').href + '#v=1&page=2&policy=keep')
  const copy = async (label: string) => {
    await button(page, label).click()
    await expect(page.getByRole('button', { name: 'Copied · ' + label })).toBeVisible()
    return page.evaluate(() => navigator.clipboard.readText())
  }
  await button(page, 'MCP').click()
  expect(await copy('Copy Codex command')).toBe(`npx --yes 200ish@${version} setup codex`)
  await expect(page.getByText('10,000 unique', { exact: true })).toBeVisible()
  await button(page, 'Claude Code').click()
  expect(await copy('Copy Claude Code command')).toBe(
    `claude mcp add --scope user twohundredish -- npx --yes -p 200ish@${version} -p solami@0.1.56 200ish mcp`,
  )
  await button(page, 'JSON').click()
  const config = JSON.parse(await copy('Copy MCP JSON')).mcpServers.twohundredish
  expect([config.command, ...config.args].join(' ')).toBe(
    `npx --yes -p 200ish@${version} -p solami@0.1.56 200ish mcp`,
  )
  await button(page, 'Claude Code').click()
  await button(page, 'Build from source').click()
  expect(await copy('Copy setup commands')).toContain('npm run mcp:check')
  await button(page, 'Already cloned').click()
  expect(await copy('Copy setup commands')).not.toContain('git clone')
  expect(await copy('Copy client configuration')).toContain('claude mcp add --scope user')
  await button(page, 'JSON').click()
  expect(JSON.parse(await copy('Copy client configuration')).mcpServers.twohundredish.args[1]).toBe(
    'mcp',
  )
  await button(page, 'Choose a task').click()
  expect(await copy('Copy example prompt')).toContain('page 2')
  await button(page, 'Saved trace').click()
  expect(await copy('Copy review prompt')).toContain('review_trace')
  await button(page, 'My exporter').click()
  expect(await copy('Copy project prompt')).toContain('page 2')
})
test('mobile onboarding is readable at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 })
  await page.goto('/playground')
  for (const [trigger, steps] of [
    ['Quick tour', ['Follow the retry', 'See the fix']],
    ['MCP', ['Codex', 'Claude Code', 'JSON', 'Choose a task', 'My exporter']],
  ] as const) {
    await button(page, trigger).click()
    for (const action of steps) {
      await button(page, action).click()
      expect(await page.locator('dialog').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    }
    await accessible(page)
    await page.keyboard.press('Escape')
  }
})

test('the tour shortcut fits beside the title at tablet breakpoints', async ({ page }) => {
  await page.goto('/playground')
  await expect(button(page, 'Quick tour')).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [741, 768, 801, 820, 851]) {
    await page.setViewportSize({ width, height: 800 })
    const dimensions = await page
      .locator('.intro')
      .evaluate((el) => [el.clientHeight, el.scrollWidth - el.clientWidth])
    expect(dimensions[0], 'Header height at ' + width).toBeLessThan(75)
    expect(dimensions[1]).toBe(0)
  }
})
