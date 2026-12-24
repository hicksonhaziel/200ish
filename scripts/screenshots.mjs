import { mkdir, readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { unzipSync } from 'fflate'
import { preview } from 'vite'
import { openLab } from '../dist/node/lab.js'

const dir = 'docs/images'
await mkdir(dir, { recursive: true })
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser
try {
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  })
  const page = await browser.newPage({
    viewport: { width: 1366, height: 828 },
    reducedMotion: 'reduce',
    deviceScaleFactor: 1.5,
    locale: 'en-US',
  })
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  async function capture(name, selector) {
    await page.mouse.move(1, 1)
    await page.evaluate(() => document.fonts.ready)
    const options = { path: dir + '/' + name + '.png', animations: 'disabled' }
    if (selector) await page.locator(selector).screenshot(options)
    else await page.screenshot({ ...options, fullPage: true })
    console.log(options.path)
  }
  await page.goto('http://127.0.0.1:' + server.httpServer.address().port + '/')
  await page.getByRole('heading', { name: 'Account export' }).waitFor()
  await capture('playground')
  await click('Quick tour')
  await click('Follow the retry')
  await capture('tour', 'dialog')
  await page.keyboard.press('Escape')
  await click('MCP')
  await click('Connect client')
  await capture('agent', 'dialog')
  await page.keyboard.press('Escape')
  await click('By page')
  await capture('by-page', '.file')
  await click('File order')
  await click('Compare exports')
  await capture('restart', 'dialog')
  await page.keyboard.press('Escape')
  await click('Check CSV')
  await click('Check example CSV')
  await capture('coverage')
  await click('Playground')
  await click('Find first repeat')
  await capture('row-match', '.workspace')
  await click('Discard partial rows')
  await page.setViewportSize({ width: 390, height: 844 })
  await capture('phone')
  await page.setViewportSize({ width: 1366, height: 828 })
  const kit = unzipSync(await readFile('docs/200ish.zip'))
  for (const [button, file] of [
    ['Import trace', 'before.trace.json'],
    ['Compare traces', 'after.trace.json'],
  ]) {
    await click(button)
    await page.locator('input[type=file]').setInputFiles({
      name: file,
      mimeType: 'application/json',
      buffer: Buffer.from(kit[file]),
    })
  }
  await page.getByRole('button', { name: 'Swap order' }).waitFor()
  await capture('comparison', 'dialog')
  const lab = await openLab()
  try {
    await page.goto(lab.url)
    await click('Run example')
    await page.getByText('Failed', { exact: true }).waitFor()
    await capture('lab')
  } finally {
    await lab.close()
  }
} finally {
  await browser?.close()
  await server.close()
}
