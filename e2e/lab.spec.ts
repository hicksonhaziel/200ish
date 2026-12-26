import { spawn, execFile } from 'node:child_process'
import { resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { version } from './release'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { promisify } from 'node:util'
import { test as base, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { analyzeCsv } from '../src/core/csv'
import { traceSchema } from '../src/core/report'

const test = base.extend<{ lab: { url: string; close: () => Promise<void> } }>({
  lab: async ({ page, context }, use) => {
    const child = spawn(process.execPath, ['dist/cli.js', 'lab', '--json'], { timeout: 75000 })
    const end = once(child, 'exit')
    const close = async () => {
      if (child.exitCode === null && !child.killed) child.kill('SIGTERM')
      await end
    }
    try {
      const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]()
      const { url } = JSON.parse((await lines.next()).value)
      expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/)
      await context.grantPermissions(['clipboard-read', 'clipboard-write'])
      const external: string[] = []
      const errors: string[] = []
      page.on('request', (request) => {
        const dest = request.url()
        if (!dest.startsWith('blob:') && !dest.startsWith('data:') && !dest.startsWith(url + '/'))
          external.push(dest)
      })
      page.on('pageerror', (err) => errors.push(err.message))
      await page.goto(url)
      await expect(page.getByRole('heading', { name: 'Local lab' })).toBeVisible()
      await use({ url, close })
      expect(external).toEqual([])
      expect(errors).toEqual([])
    } finally {
      await close()
    }
  },
})

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true }).first()
}

async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])).toEqual(
    [],
  )
}

async function fits(page: Page) {
  for (const width of [320, 390, 570, 591, 768, 851, 1024, 1101, 1366]) {
    await page.setViewportSize({ width, height: 820 })
    const excess = await page.evaluate(() => [
      document.body.scrollWidth - window.innerWidth,
      ...[
        ...document.querySelectorAll(
          '.visit-grid, .counts, .segment, .section-head, .setup-select, .preview-pages',
        ),
      ].map((el) => el.scrollWidth - el.clientWidth),
    ])
    expect(Math.max(...excess), 'overflow at ' + width).toBeLessThanOrEqual(1)
  }
}

test('run the SDK, inspect the actual CSV and compare the same requests after a fix', async ({
  page,
  lab,
}) => {
  expect(page.url()).toBe(lab.url + '/')
  await expect(page.getByRole('heading', { name: 'Planned scan' })).toBeVisible()
  await expect(page.locator('.lab footer')).toContainText('200ish v' + version)
  await accessible(page)
  await fits(page)
  await button(page, 'Run example').click()
  await expect(page.locator('.result-card .badge')).toHaveText('Failed')
  await expect(page.locator('.metric b')).toHaveText(['10,000', '8,000', '2,000', '2,000'])
  await expect(page.locator('.visit-grid button')).toHaveCount(13)
  await page.getByRole('button', { name: /Request 04, page 1/ }).press('Enter')
  await expect(page.locator('.visit-detail')).toContainText('Page 1 · Visit 2')
  await fits(page)
  await accessible(page)
  const exported = page.waitForEvent('download')
  await button(page, 'Download CSV').click()
  const csv = await readFile(await (await exported).path(), 'utf8')
  const saved = page.waitForEvent('download')
  await button(page, 'Save trace').click()
  const json = await readFile(await (await saved).path(), 'utf8')
  expect(json).not.toMatch(/127\.0\.0\.1|200ish-lab|rpcUrl|local-only/)
  const actual = traceSchema.parse(JSON.parse(json))
  expect(actual.output).toEqual(analyzeCsv(csv).report.output)
  expect(actual.source).toBeUndefined()
  await button(page, 'Inspect CSV').click()
  await expect(page.locator('.csv-source')).toContainText('SDK export.csv')
  await expect(page.locator('.metric b')).toHaveText(['10,000', '8,000', '2,000', '2,000'])
  await button(page, 'Back to local lab').click()
  await button(page, 'Try a clean restart').click()
  await expect(page.locator('.result-card .badge')).toHaveText('Passed')
  await expect(page.locator('.metric b')).toHaveText(['10,000', '10,000', '0', '0'])
  await page.reload()
  await button(page, 'Compare runs').click()
  await expect(page.getByRole('dialog')).toContainText('Same request history')
  await button(page, 'Copy report as Markdown').click()
  const text = await page.evaluate(() => navigator.clipboard.readText())
  expect(text).toContain('Discard partial rows')
  expect(text).toContain('8,000 | 10,000')
  expect(text).not.toMatch(/127\.0\.0\.1|local-only|rpcUrl/)
  await page.keyboard.press('Escape')
  await button(page, 'Playground').click()
  await button(page, 'Share offline scenario').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).not.toContain('127.0.0.1')
})

test('a second project process uses the temporary fixture and the browser sees its verdict', async ({
  page,
  lab,
}) => {
  await button(page, 'My project').click()
  await button(page, 'Page 7').click()
  await button(page, 'Start local fixture').click()
  await expect(page.getByText('Listening', { exact: true })).toBeVisible()
  await expect(page.locator('body')).not.toContainText('127.0.0.1')
  await accessible(page)
  await fits(page)
  await button(page, 'Copy test command').click()
  const command = await page.evaluate(() => navigator.clipboard.readText())
  async function runCopied(text: string, strategy: 'export' | 'rpc') {
    const rpc = text.split(' ')[0]!.slice('ISH_RPC_URL='.length)
    expect(rpc).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/[a-f0-9]{32}\/sol$/)
    const file = resolve('examples', strategy, 'export.test.mjs')
    const quoted = "'" + file.replaceAll("'", "'\\''") + "'"
    expect(text).toBe('ISH_RPC_URL=' + rpc + ' node --test ' + quoted)
    // Developers may launch the lab with npx and run its command anywhere.
    await promisify(execFile)('/bin/sh', ['-c', text], { cwd: tmpdir(), timeout: 18000 })
    return rpc
  }
  const rpc = await runCopied(command, 'export')
  await expect(page.locator('.result-card .badge')).toHaveText('Passed')
  await expect(page.locator('.visit-grid button')).toHaveCount(17)
  await expect(button(page, 'Copy ISH_RPC_URL')).toHaveCount(0)
  await expect(button(page, 'Download CSV')).toHaveCount(0)
  await expect(page.locator('body')).not.toContainText(rpc)
  await button(page, 'Start local fixture').click()
  await button(page, 'HTTP cursor retry').click()
  await button(page, 'Copy test command').click()
  const retry = await page.evaluate(() => navigator.clipboard.readText())
  const rpc2 = await runCopied(retry, 'rpc')
  expect(rpc2).not.toBe(rpc)
  await expect(page.locator('.result-card .badge')).toHaveText('Passed')
  await expect(page.locator('.visit-grid button')).toHaveCount(11)
  await button(page, 'Compare runs').click()
  await expect(page.getByRole('dialog')).toContainText('Same complete set, 6 fewer requests.')
  await button(page, 'Swap order').click()
  await expect(page.getByRole('dialog')).toContainText('Same complete set, 6 more requests.')
  await page.keyboard.press('Escape')
  await button(page, 'Start local fixture').click()
  await button(page, 'Stop run').click()
  await expect(page.locator('.result-card .badge')).toHaveText('Unverified')
  await button(page, 'Start local fixture').click()
  await expect(page.getByText('Listening', { exact: true })).toBeVisible()
  await lab.close()
  await expect(page.getByRole('alert')).toContainText('Connection lost')
  await expect(button(page, 'Copy ISH_RPC_URL')).toHaveCount(0)
})

test('persistent failure has no export and a control run cannot be compared to the fault', async ({
  page,
  lab,
}) => {
  expect(page.url()).toContain(lab.url)
  await page.getByLabel('RPC response').selectOption('always')
  await button(page, 'Page 2').click()
  await button(page, 'Run example').click()
  await expect(page.locator('.result-card .badge')).toHaveText('Unverified')
  await expect(page.locator('.visit-grid .limit')).toHaveCount(2)
  await expect(button(page, 'Download CSV')).toHaveCount(0)
  await page.getByLabel('RPC response').selectOption('none')
  await button(page, 'Run example').click()
  await expect(page.locator('.result-card .badge')).toHaveText('Passed')
  await expect(button(page, 'Compare runs')).toHaveCount(0)
  await expect(page.locator('.visit-grid button')).toHaveCount(10)
})
