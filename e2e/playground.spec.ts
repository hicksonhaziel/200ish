import { unzipSync } from 'fflate'
import { pathToFileURL } from 'node:url'
import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

function button(page: Page, name: string) {
  return page.getByRole('button', { name, exact: true }).first()
}
async function accessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])).toEqual(
    [],
  )
}

test('follow two source requests to the same account and fix the CSV with only the keyboard', async ({
  page,
}) => {
  const external: string[] = []
  page.on('request', (req) => {
    if (!req.url().startsWith('http://127.0.0.1:4187/')) external.push(req.url())
  })
  await page.goto('/playground')
  await expect(page.locator('.metric b')).toHaveText(['10,000', '8,000', '2,000', '2,000'])
  await expect(page.getByText('HTTP 200 OK')).toBeVisible()
  await expect(page.getByText('RPC -32005')).toBeVisible()
  const history = await page.locator('.request').allTextContents()
  expect(history).toHaveLength(13)
  await button(page, 'Find first repeat').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Matching rows' })).toBeVisible()
  await expect(page.locator('tbody td:first-child')).toHaveText(['1', '2,001'])
  const keys = await page.locator('.long-id').allTextContents()
  expect(keys[0]).toBe(keys[1])
  await expect(page.locator('.request.selected')).toHaveCount(2)
  await expect(page.locator('.mapping button')).toHaveText([
    /Row 1.*Request 01/,
    /Row 2,001.*Request 04/,
  ])
  await page.locator('.mapping button').last().press('Enter')
  await expect(page.getByRole('heading', { name: 'Request 04' })).toBeVisible()
  await button(page, 'Request').press('Enter')
  await expect(page.locator('.payload')).toContainText('getProgramAccountsV2')
  await button(page, 'See code').press('Enter')
  await expect(page.locator('.diff')).toContainText('rows.length = 0')
  await button(page, 'Discard partial rows').press('Enter')
  await expect(page.getByText('Verified', { exact: true })).toBeVisible()
  await expect(page.locator('.metric b')).toHaveText(['10,000', '10,000', '0', '0'])
  expect(await page.locator('.request').allTextContents()).toEqual(history)
  await button(page, 'Repeated').press('Enter')
  await expect(page.getByText('No repeated rows.')).toBeVisible()
  expect(external).toEqual([])
})

test('the downloaded CSV and browser trace agree with the SDK output', async ({ page }, info) => {
  const before = info.outputPath('before.csv'),
    trace = info.outputPath('before.json')
  await promisify(execFile)(process.execPath, [
    'dist/cli.js',
    'demo',
    '--case',
    'restart-cap',
    '--trace',
    trace,
    '--csv',
    before,
  ])
  await page.goto('/playground')
  for (const [trigger, path] of [
    ['Download CSV', 'accounts.csv'],
    ['Save trace', 'simulation.json'],
  ] as const) {
    const download = page.waitForEvent('download')
    await button(page, trigger).click()
    await (await download).saveAs(info.outputPath(path))
  }
  expect(await readFile(info.outputPath('accounts.csv'), 'utf8')).toBe(
    await readFile(before, 'utf8'),
  )
  const captured = JSON.parse(await readFile(trace, 'utf8'))
  expect(JSON.parse(await readFile(info.outputPath('simulation.json'), 'utf8'))).toEqual({
    ...captured,
    source: 'browser',
  })
  await button(page, 'Import trace').click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'wrong.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ ...captured, secret: 'private' })),
  })
  await expect(page.getByRole('alert')).toContainText('valid 200ish')
  await page.locator('input[type=file]').setInputFiles(trace)
  await expect(page.getByRole('heading', { name: 'Recorded trace' })).toBeVisible()
  await expect(page.getByText('Row 2,001 repeated row 1.')).toBeVisible()
  await expect(page.getByText('failed', { exact: true })).toBeVisible()
  await button(page, 'Back to playground').click()
  await button(page, 'Discard partial rows').click()
  const fixed = page.waitForEvent('download')
  await button(page, 'Download CSV').click()
  const ids = (await readFile(await (await fixed).path(), 'utf8')).trim().split('\n').slice(1)
  expect(ids.length).toBe(10000)
  expect(new Set(ids).size).toBe(10000)
})

test('replay, search, page selection, sharing and agent tasks stay in sync', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/playground')
  await page.getByLabel('Fail on page').selectOption('7')
  await expect(page.locator('.metric b')).toHaveText(['10,000', '6,000', '4,000', '4,000'])
  await button(page, 'Replay').click()
  await expect(button(page, 'Download CSV')).toBeDisabled()
  await expect(page.getByText('Scanning…')).toBeVisible()
  await expect(button(page, 'Download CSV')).toBeEnabled({ timeout: 12500 })
  await button(page, 'Search rows').click()
  await page.getByRole('textbox', { name: 'Search rows' }).fill('6,001')
  await expect(page.locator('tbody td:first-child')).toHaveText(['6,001'])
  await page.keyboard.press('Escape')
  await button(page, 'Missing').click()
  await expect(page.locator('tbody td:first-child').first()).toHaveText('6,001')
  await page.getByRole('button', { name: /Inspect missing row 6001/ }).click()
  await expect(page.getByText('Missing account', { exact: true })).toBeVisible()
  await button(page, 'Discard partial rows').click()
  await button(page, 'Share scenario link').click()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  expect(url).toContain('#v=1&page=7&policy=discard')
  await page.goto(url)
  await page.reload()
  await expect(page.locator('.badge')).toHaveText('Verified')
  await button(page, 'Copy agent task').click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('page 7')
  await button(page, 'Reset').click()
  await expect(page.getByLabel('Fail on page')).toHaveValue('3')
  await expect(page.locator('.badge')).toHaveText('Integrity failed')
})

test('keyboard and accessibility checks cover opening, debugging, fixing and importing', async ({
  page,
}) => {
  await page.goto('/playground')
  await expect(button(page, 'Find first repeat')).toBeVisible()
  await accessible(page)
  await button(page, 'Find first repeat').click()
  await accessible(page)
  await button(page, 'Discard partial rows').click()
  await accessible(page)
  for (const trigger of ['MCP', 'Local CLI', 'How it works', 'Import trace']) {
    await button(page, trigger).press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await accessible(page)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(button(page, trigger)).toBeFocused()
  }
})

test('phone and tablet layouts fit the viewport and support the full recovery path', async ({
  page,
}) => {
  await page.goto('/playground')
  for (const width of [320, 375, 390, 540, 560, 768, 860, 1024, 1440]) {
    await page.setViewportSize({ width, height: 800 })
    for (const p of ['3', '7']) {
      await page.getByLabel('Fail on page').selectOption(p)
      const overflow = await page.evaluate(() =>
        [
          document.body.scrollWidth - window.innerWidth,
          ...[
            ...document.querySelectorAll(
              'td,th,.request-rail,.counts,.section-head,.run-controls,.block-grid',
            ),
          ]
            .filter((el) => el.clientWidth)
            .map((el) => Math.max(0, el.scrollWidth - el.clientWidth - 1)),
        ].some((v) => v > 0),
      )
      expect(overflow, 'overflow at ' + width + ' page ' + p).toBe(false)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByLabel('Fail on page').selectOption('2')
  await button(page, 'Find first repeat').click()
  await expect(page.getByText('Matching rows')).toBeInViewport()
  await button(page, 'Discard partial rows').click()
  await expect(page.getByText('Verified', { exact: true })).toBeInViewport()
  await accessible(page)
})

test('the single HTML file works offline and never puts its local path on the clipboard', async ({
  page,
  context,
}) => {
  const requests: string[] = []
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => requests.push(r.url()))
  await context.setOffline(true)
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const url = pathToFileURL('web-dist/200ish.html').href
  await page.goto(url)
  await button(page, 'Find first repeat').click()
  await expect(page.locator('tbody td:first-child')).toHaveText(['1', '2,001'])
  await button(page, 'Discard partial rows').click()
  await button(page, 'Share offline scenario').click()
  const clipboard = await page.evaluate(() => navigator.clipboard.readText())
  expect(clipboard).toContain('#v=1&page=3&policy=discard')
  expect(clipboard).not.toContain('file:')
  await page.reload()
  await expect(page.locator('.badge')).toHaveText('Verified')
  expect(
    await page.evaluate(async () => {
      await document.fonts.ready
      return document.fonts.check('14px Inter')
    }),
  ).toBe(true)
  expect(requests.every((r) => r.startsWith(url))).toBe(true)
  expect(errors).toEqual([])
})

test('the downloadable comparison rejects mismatched runs and copies only recorded counts', async ({
  page,
  context,
}) => {
  const zip = unzipSync(await readFile('docs/200ish.zip'))
  const before = Buffer.from(zip['before.trace.json']!)
  const after = Buffer.from(zip['after.trace.json']!)
  const trace = (bytes: Buffer) =>
    page.locator('input[type=file]').setInputFiles({
      name: 'private-local-path.trace.json',
      mimeType: 'application/json',
      buffer: bytes,
    })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/playground')
  await button(page, 'Import trace').click()
  await trace(before)
  await button(page, 'Compare traces').click()
  const wrong = JSON.parse(after.toString())
  wrong.scenario.page = 7
  wrong.steps = []
  wrong.output = null
  await trace(Buffer.from(JSON.stringify(wrong)))
  await expect(page.getByRole('alert')).toContainText('same fault policy and page')
  await trace(after)
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Same request history/)).toBeVisible()
  const unique = dialog.getByRole('row', { name: /Unique IDs/ }).locator('td')
  await expect(unique).toHaveText(['8,000', '10,000'])
  await button(page, 'Copy report as Markdown').click()
  const report = await page.evaluate(() => navigator.clipboard.readText())
  expect(report).toContain('| Missing IDs | 2,000 | 0 |')
  expect(report).not.toContain('private-local')
  await button(page, 'Swap order').click()
  await expect(unique).toHaveText(['10,000', '8,000'])
  await accessible(page)
  await page.setViewportSize({ width: 320, height: 660 })
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Compare traces')).toBeFocused()
  await button(page, 'Compare traces').click()
  const unknown = JSON.parse(after.toString())
  unknown.output = null
  await trace(Buffer.from(JSON.stringify(unknown)))
  await expect(dialog.getByText('unverified')).toBeVisible()
  await expect(unique).toHaveText(['8,000', '—'])
})

test('pause, scrub and compare received rows with the capped export', async ({ page }) => {
  await page.goto('/playground')
  await button(page, 'Step through requests').click()
  await expect(page.locator('.badge')).toHaveText('Paused')
  await expect(page.locator('.metric b')).toHaveText(['1,000', '1,000', '0', '—'])
  await button(page, 'Step forward').click()
  await button(page, 'Step forward').click()
  await expect(page.locator('.step-meaning')).toContainText('Rate limit')
  await accessible(page)
  await page.locator('.request').nth(2).press('ArrowRight')
  await expect(page.locator('.metric b')).toHaveText(['3,000', '2,000', '1,000', '—'])
  await page.locator('.request').nth(3).press('End')
  await expect(page.locator('.scrub-counts')).toContainText('12,000 received')
  await expect(page.locator('.scrub-counts')).toContainText('10,000 in file')
  await expect(page.locator('.explanation')).toContainText('trimmed')
  await button(page, 'Step backward').click()
  await expect(page.locator('.scrub-counts')).toContainText('11,000 received')
  await page.keyboard.press('Escape')
  await expect(button(page, 'Replay')).toBeFocused()
  await button(page, 'Discard partial rows').click()
  await button(page, 'Replay').click()
  await button(page, 'Pause').click()
  await page.locator('.request').nth(3).click()
  await expect(page.locator('.step-meaning')).toContainText('2,000 partial rows cleared')
  await expect(page.locator('.metric b')).toHaveText(['1,000', '1,000', '0', '—'])
  await button(page, 'End replay').click()
  await expect(page.locator('.badge')).toHaveText('Verified')
  await accessible(page)
})

test('check a local CSV, find specific rows and export only aggregate counts', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  const requests: string[] = []
  await page.goto('/200ish.html')
  await button(page, 'Check CSV').click()
  await accessible(page)
  page.on('request', (r) => requests.push(r.url()))
  await button(page, 'Check example CSV').click()
  await expect(page.locator('.metric b')).toHaveText(['10,000', '8,000', '2,000', '2,000'])
  await page.getByRole('button', { name: /Page 09.*0 present/ }).click()
  await expect(page.locator('.issue-list')).toContainText('Fixture row 8,001')
  await page.getByRole('searchbox').fill('8,240')
  await expect(page.locator('.issue-list>div')).toHaveCount(1)
  await expect(page.locator('.issue-list')).toContainText('8,240')
  await accessible(page)
  const file = async (text: string) =>
    page.locator('input[type=file]').setInputFiles({
      name: 'customer-specific-name.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(text),
    })
  await file('label,account\r\n"quoted, note",private-key-value\r\nlabel,private-key-value\r\n')
  await expect(page.getByRole('status').filter({ hasText: 'Choose the column' })).toBeVisible()
  await page.getByRole('combobox').selectOption('account')
  await expect(page.getByText('No fixture IDs matched.')).toBeVisible()
  await button(page, 'Unexpected').click()
  await expect(page.locator('.issue-list')).toContainText('Unknown ID')
  await button(page, 'Copy report').click()
  const report = await page.evaluate(() => navigator.clipboard.readText())
  expect(report).toContain('1 unexpected')
  expect(report).not.toMatch(/customer-specific|private-key|quoted, note/)
  const dl = page.waitForEvent('download')
  await button(page, 'JSON').click()
  const content = await readFile(await (await dl).path(), 'utf8')
  expect(content).not.toMatch(/customer-specific|private-key|quoted, note/)
  expect(JSON.parse(content).output.unexpected).toBe(1)
  await file('pubkey\n"broken')
  await expect(page.getByRole('alert')).toContainText('Invalid CSV')
  await expect(page.locator('.metric')).toHaveCount(0)
  await button(page, 'Remove CSV').click()
  await expect(button(page, 'Check example CSV')).toBeVisible()
  await button(page, 'Playground').click()
  await button(page, 'Discard partial rows').click()
  await button(page, 'Check CSV').click()
  await button(page, 'Check example CSV').click()
  await expect(page.getByText('No discrepancies')).toBeVisible()
  await expect(page.locator('.badge')).toHaveText('Complete')
  for (const width of [320, 375, 768, 851, 920, 1010, 1250]) {
    await page.setViewportSize({ width, height: 800 })
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
  }
  expect(requests.filter((url) => !url.startsWith('blob:'))).toEqual([])
})

test('compare the exact pages kept, cleared and trimmed on a restart', async ({ page }) => {
  await page.goto('/playground')
  await button(page, 'Compare exports').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.receipt-outcome')).toContainText('Request 12 · Page 09')
  await expect(dialog.locator('.receipt-outcome')).toContainText('Rows 8,001–9,000')
  await dialog.getByRole('button', { name: /Request 04,/ }).click()
  await expect(dialog.locator('.receipt-outcome')).toContainText(
    'Rows 2,001–3,000 · Already in file',
  )
  await accessible(page)
  await button(page, 'Inspect request 04').click()
  await expect(page.getByRole('heading', { name: 'Request 04' })).toBeVisible()
  await page.getByLabel('Fail on page').selectOption('7')
  await button(page, 'Compare exports').click()
  await expect(dialog.locator('.receipt-outcome')).toContainText('Request 14 · Page 07')
  await expect(dialog.locator('.receipt-outcome')).toContainText('Missing from file')
  await expect(dialog.locator('button .repeated')).toHaveCount(4)
  await dialog.getByRole('button', { name: /Request 12,/ }).click()
  await expect(dialog.locator('.receipt-outcome')).toContainText('First copy kept')
  for (const width of [320, 390, 768, 1130]) {
    await page.setViewportSize({ width, height: 740 })
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await dialog.getByRole('button', { name: 'Apply clean restart' }).click()
  await expect(page.locator('.badge')).toHaveText('Verified')
  await expect(page.locator('.badge')).toBeInViewport()
  await expect(page.locator('.recovery')).toContainText('6,000 partial rows')
})

test('link page coverage and row sources while keeping the selected request pinned', async ({
  page,
}) => {
  await page.goto('/playground')
  const rail = page.locator('.request-rail')
  const grid = page.locator('.block-grid')
  await expect(rail.locator('button[tabindex="0"]')).toHaveCount(1)
  await expect(grid.locator('button[tabindex="0"]')).toHaveCount(1)
  await grid.locator('button').nth(2).hover()
  await expect(rail.locator('button').nth(3)).toHaveClass(/linked/)
  await expect(page.getByRole('heading', { name: 'Request 03' })).toBeVisible()
  await rail.locator('button').nth(4).hover()
  await expect(grid.locator('button').nth(3)).toHaveClass(/linked/)
  await expect(page.locator('.map-unit')).toContainText('3,001–4,000')
  await button(page, 'By page').click()
  await expect(grid.locator('.gap-page')).toHaveCount(2)
  await expect(grid.locator('.repeated')).toHaveCount(2)
  await grid.locator('button').nth(1).click()
  await expect(page.locator('tbody td:first-child')).toHaveText(['1,001', '3,001'])
  await expect(rail.locator('.selected')).toHaveCount(2)
  await accessible(page)
  await grid.locator('button').nth(1).press('End')
  await page.keyboard.press('Enter')
  await expect(page.locator('tbody td:first-child').first()).toHaveText('9,001')
  await expect(page.getByRole('heading', { name: 'Missing account' })).toBeVisible()
  await button(page, 'Search rows').click()
  await page.getByRole('textbox', { name: 'Search rows' }).fill('9,017')
  await expect(page.locator('tbody td:first-child')).toHaveText(['9,017'])
  await page.keyboard.press('Escape')
  await button(page, 'All rows').click()
  await page.locator('.row-source').first().click()
  await expect(page.getByRole('heading', { name: 'Request 01' })).toBeVisible()
  await button(page, 'Repeated').click()
  await page.locator('.row-source').nth(2).click()
  await expect(page.locator('tbody td:first-child')).toHaveText(['3', '2,003'])
  await button(page, 'File order').click()
  await button(page, 'Discard partial rows').click()
  await button(page, 'By page').click()
  await expect(grid.locator('.gap-page,.repeated')).toHaveCount(0)
})

test('paste single CLI and MCP inspection results without trusting their supplied verdict', async ({
  page,
}) => {
  const { stdout } = await promisify(execFile)(process.execPath, [
    'dist/cli.js',
    'demo',
    '--case',
    'restart-cap',
    '--json',
  ])
  const input = JSON.parse(stdout)
  const kit = unzipSync(await readFile('docs/200ish.zip'))
  await page.goto('/200ish.html')
  await button(page, 'Import trace').click()
  await button(page, 'Paste JSON').click()
  const box = page.getByRole('textbox', { name: /Trace or inspect_run/ })
  await expect(box).toBeFocused()
  await accessible(page)
  for (const [value, message] of [
    [JSON.stringify({ ...input, verdict: 'passed' }), 'does not match'],
    [JSON.stringify({ ...input, rpcUrl: 'private' }), 'valid 200ish'],
    ['x'.repeat(65537), '64 KiB'],
    ['unrelated', 'one JSON object'],
  ] as const) {
    await box.fill(value)
    await button(page, 'Open trace').click()
    await expect(page.getByRole('alert')).toContainText(message)
  }
  await box.fill(stdout)
  await button(page, 'Open trace').press('Enter')
  await expect(page.getByText('failed', { exact: true })).toBeVisible()
  await button(page, 'Compare traces').click()
  await button(page, 'Paste JSON').click()
  await box.fill(Buffer.from(kit['after.trace.json']!).toString('utf8'))
  await button(page, 'Compare this trace').click()
  await expect(page.getByRole('dialog')).toContainText('2,000 fewer missing IDs')
})
