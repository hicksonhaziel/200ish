// A project can exercise the fixture with its own HTTP client. This example
// retries a failed cursor once, so a restart never replays earlier pages.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { attachCase, openCase, parseAccountCsv, PROGRAM, PAGE_SIZE } from '200ish'

async function writeAccounts(rpcUrl, file) {
  const rows = ['pubkey']
  let paginationKey = null
  let retried = false
  for (let id = 1; id <= 11; id++) {
    const response = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: 'getProgramAccountsV2',
        params: [
          PROGRAM,
          { filters: [{ dataSize: 165 }], limit: PAGE_SIZE, encoding: 'base64', paginationKey },
        ],
      }),
    })
    if (!response.ok) throw new Error('Fixture HTTP status ' + response.status)
    const body = await response.json()
    if (body.error) {
      if (body.error.code !== -32005 || retried) throw new Error(body.error.message)
      retried = true
      await wait(100)
      continue // Retry this exact cursor without writing any rows for the error.
    }
    const page = body.result.value
    for (const account of page.accounts) rows.push(account.pubkey)
    paginationKey = page.paginationKey
    if (paginationKey === null) {
      await writeFile(file, rows.join('\n') + '\n', { flag: 'wx', mode: 0o600 })
      return
    }
  }
  throw new Error('Request budget exhausted')
}

test('retrying the same cursor writes each account to disk once', async (t) => {
  const faultPage = 7
  const url = process.env.ISH_RPC_URL
  const run = url ? attachCase(url) : await openCase({ page: faultPage, fault: 'once' })
  if ('close' in run) t.after(run.close)
  const dir = await mkdtemp(join(tmpdir(), '200ish-export-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const file = join(dir, 'accounts.csv')

  await writeAccounts(run.rpcUrl, file)
  const record = await run.assertOutput(parseAccountCsv(await readFile(file, 'utf8')))
  assert.equal(record.output.inOrder, true)
  if (!url)
    assert.deepEqual(
      record.steps.map((s) => s.page),
      Array.from({ length: 10 }, (_, i) => i + 1).flatMap((page) =>
        page === faultPage ? [page, page] : [page],
      ),
    )
})
