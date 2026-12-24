import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { openReadScript } from '200ish'
import { localTls } from './tls.mjs'

if (!process.argv[2])
  throw new Error('Usage: node examples/alight/run.mjs /path/to/Alight [--json]')
const root = resolve(process.argv[2])
const binary = join(root, 'target/debug/alight')
const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))
const first = (await readJson(join(root, 'data/fixtures/rpc_wallet_transaction.json'))).response
  .result
const wallet = first.transaction.message.accountKeys[0]
// A second synthetic record lets us interrupt a capture after one accepted row.
const second = structuredClone(first)
second.transaction.signatures[0] = '1'.repeat(64)
second.slot--
second.blockTime--
const transactions = [first, second]
const signatures = transactions.map(({ transaction, slot, blockTime, meta }) => ({
  signature: transaction.signatures[0],
  slot,
  blockTime,
  err: meta.err,
  confirmationStatus: 'finalized',
}))
const genesis = {
  method: 'getGenesisHash',
  params: [],
  result: '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d',
}
const list = {
  method: 'getSignaturesForAddress',
  params: [wallet, { commitment: 'finalized', limit: 2 }],
}
const lookup = (i) => ({
  method: 'getTransaction',
  params: [
    signatures[i].signature,
    { commitment: 'finalized', encoding: 'json', maxSupportedTransactionVersion: 0 },
  ],
})
const start = [genesis, { ...list, result: signatures }, { ...lookup(0), result: first }]
const cases = [
  ['Two transactions', [...start, { ...lookup(1), result: second }], { rows: 2, unavailable: 0 }],
  [
    'Rate limit on second lookup',
    [...start, { ...lookup(1), rateLimit: true }],
    { error: 'RPC rejected request (code -32005)' },
  ],
  [
    'Second transaction unavailable',
    [...start, { ...lookup(1), result: null }],
    { rows: 1, unavailable: 1 },
  ],
  ['Empty list, matching ID', [genesis, { ...list, result: [] }], { rows: 0, unavailable: 0 }],
  [
    'Empty list, wrong ID',
    [genesis, { ...list, result: [], responseId: 999 }],
    { error: 'unexpected response format' },
  ],
]

async function check(cwd, tls, name, steps, expected) {
  const run = await openReadScript(steps, tls)
  const file = join(cwd, 'capture.json')
  try {
    // No inherited tokens, .env, proxy settings, or live endpoints.
    const args = [
      'receipt',
      'fetch-rpc',
      '--wallet',
      wallet,
      '--recipients',
      'recipients.json',
      '--from',
      '2026-10-04T00:00:00Z',
      '--through',
      '2026-10-04T23:59:59Z',
      '--limit',
      '2',
      '--output',
      file,
    ]
    const result = await promisify(execFile)(binary, args, {
      cwd,
      timeout: 15000,
      env: {
        SOLAMI_RPC_URL: run.rpcUrl,
        SSL_CERT_FILE: join(cwd, 'ca.pem'),
      },
    }).catch((error) => {
      if (error.code !== 2)
        throw new Error('Could not run the Alight test binary. Check the build instructions.')
      return error
    })
    run.assertComplete()
    const history = run.inspect()
    const capture = await readJson(file).catch((error) => {
      if (error.code !== 'ENOENT') throw error
      return null
    })
    const summary = result.stdout ? JSON.parse(result.stdout) : null
    const rows = capture?.rows.length ?? null
    const exit = result.code ?? 0
    const pass = expected.error
      ? exit === 2 && result.stderr.includes(expected.error) && rows === null
      : exit === 0 &&
        rows === expected.rows &&
        summary?.transactions === rows &&
        summary.unavailable === expected.unavailable &&
        summary.provider_requests === steps.length &&
        summary.transactions_sent === 0 &&
        capture.rows.every((row, i) => row.transaction.signature === signatures[i].signature)
    return { name, pass, history, expected, exit, rows, unavailable: summary?.unavailable ?? null }
  } finally {
    await run.close()
    await rm(file, { force: true })
  }
}

const cwd = await mkdtemp(join(tmpdir(), '200ish-alight-'))
try {
  const tls = await localTls(cwd)
  await writeFile(join(cwd, 'recipients.json'), '[]')
  const results = []
  for (const scenario of cases) results.push(await check(cwd, tls, ...scenario))
  if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 2))
  else
    for (const { name, pass, exit, rows, unavailable, history, expected } of results) {
      console.log(
        pass ? 'PASS' : 'FAIL',
        name,
        '· exit',
        exit,
        '·',
        rows === null ? 'no file' : rows + ' rows, ' + unavailable + ' unavailable',
      )
      console.log(
        '    ' +
          history
            .map(
              (v) =>
                v.method +
                (v.code
                  ? ' (' + v.code + ')'
                  : v.responseId !== v.requestId
                    ? ' (ID ' + v.requestId + ' → ' + v.responseId + ')'
                    : ''),
            )
            .join(' → '),
      )
      if (!pass)
        console.log(
          '    Expected',
          expected.error ? expected.error + ' and no file' : JSON.stringify(expected),
        )
    }
  if (results.some((r) => !r.pass)) process.exitCode = 1
} finally {
  await rm(cwd, { recursive: true, force: true })
}
