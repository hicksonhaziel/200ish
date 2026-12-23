import { spawn, execFile } from 'node:child_process'
import { readFile, mkdtemp, writeFile, rm } from 'node:fs/promises'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { simulate } from '../dist/core/simulate.js'
import { traceSchema } from '../dist/index.js'
import { exportAccounts } from '../dist/node/exporter.js'

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), '200ish-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  return dir
}

function cli(args, env = {}) {
  return new Promise((resolve) =>
    execFile(
      process.execPath,
      ['dist/cli.js', ...args],
      { timeout: 30000, env: { ...process.env, ...env } },
      (error, stdout, stderr) => resolve({ exit: error?.code ?? (error ? 2 : 0), stdout, stderr }),
    ),
  )
}

test('CLI emits a portable trace that contains counts rather than raw IDs or endpoints', async (t) => {
  const dir = await scratch(t)
  const path = join(dir, 'bad.json')
  const csv = join(dir, 'bad.csv')
  const run = await cli([
    'demo',
    '--case',
    'restart-cap',
    '--trace',
    path,
    '--csv',
    csv,
    '--assert',
    '--json',
  ])
  assert.equal(run.exit, 1, run.stderr)
  const content = await readFile(path, 'utf8')
  const parsed = traceSchema.parse(JSON.parse(content))
  assert.equal(parsed.output.missing, 2000)
  assert.equal(parsed.steps.length, 13)
  const lines = (await readFile(csv, 'utf8')).trim().split('\n')
  assert.equal(lines.length, 10001)
  assert.equal(lines[1], lines[2001])
  assert.equal(content.includes(lines[1]), false)
  assert.doesNotMatch(content, /127\.0\.0\.1|api_key/)
  const offline = await cli(['check', csv, '--json'])
  assert.equal(offline.exit, 1, offline.stderr)
  assert.deepEqual(JSON.parse(offline.stdout).output, parsed.output)
  assert.equal(offline.stdout.includes(lines[1]), false)
  const check = await cli(['inspect', path, '--assert', '--json'])
  assert.equal(check.exit, 1)
  assert.deepEqual(JSON.parse(check.stdout), JSON.parse(run.stdout))
  assert.equal((await cli(['demo', '--case', 'discard', '--trace', path])).exit, 2)
  assert.equal(await readFile(path, 'utf8'), content)
})

test('a second process submits a finished file to serve, and both exit on success', async (t) => {
  const dir = await scratch(t)
  const path = join(dir, 'good.csv')
  const server = spawn(process.execPath, ['dist/cli.js', 'serve', '--json', '--page', '7'], {
    timeout: 20000,
  })
  t.after(() => {
    if (server.exitCode === null) server.kill()
  })
  const end = once(server, 'close')
  const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]()
  const { rpcUrl } = JSON.parse((await lines.next()).value)
  const csv = await exportAccounts(rpcUrl, 'discard')
  await writeFile(path, csv.replaceAll('\n', '\r\n'))
  const inspected = await cli(['check', path, '--json'], { ISH_RPC_URL: '' })
  assert.equal(inspected.exit, 0, inspected.stderr)
  assert.equal(JSON.parse(inspected.stdout).complete, true)
  assert.equal('verdict' in JSON.parse(inspected.stdout), false)
  await writeFile(
    path,
    'note,address\r\n' +
      csv
        .trim()
        .split('\n')
        .slice(1)
        .map((k) => '"test, run",' + k)
        .join('\r\n'),
  )
  const result = await cli(['verify', path, '--column', 'address', '--json'], {
    ISH_RPC_URL: rpcUrl,
  })
  assert.equal(result.exit, 0, result.stderr)
  assert.equal(JSON.parse(result.stdout).verdict, 'passed')
  assert.deepEqual(JSON.parse((await lines.next()).value), JSON.parse(result.stdout))
  assert.equal((await end)[0], 0)
  await assert.rejects(fetch(rpcUrl))
})

test('CLI refuses invalid parameters, bogus traces and ambiguous file writes', async (t) => {
  const dir = await scratch(t)
  const file = join(dir, 'bad.json')
  await writeFile(file, '{}')
  for (const args of [
    ['demo', '--page', '6'],
    ['inspect', file],
    ['demo', '--trace', file],
    ['verify', file],
    ['check', file],
    ['demo', '--column', 'address'],
  ]) {
    assert.equal((await cli(args, { ISH_RPC_URL: '' })).exit, 2)
  }
})

test('compare checks only the second result and rejects different scenarios or invalid files', async (t) => {
  const dir = await scratch(t)
  const before = join(dir, 'before.json')
  const after = join(dir, 'after.json')
  const config = { page: 3, fault: 'once' }
  const run = simulate(config, 'discard').record
  await writeFile(before, JSON.stringify({ ...simulate(config, 'keep').record, source: 'browser' }))
  await writeFile(after, JSON.stringify(run))
  const result = await cli(['compare', before, after, '--assert', '--json'])
  assert.equal(result.exit, 0, result.stderr)
  const diff = JSON.parse(result.stdout)
  assert.equal(diff.sameRequests, true)
  assert.deepEqual(diff.sources, { before: 'browser', after: 'local' })
  assert.equal(diff.before.output.missing, 2000)
  assert.equal(diff.after.verdict, 'passed')
  assert.equal((await cli(['compare', after, before, '--assert'])).exit, 1)
  await writeFile(after, JSON.stringify({ ...run, output: null }))
  assert.equal((await cli(['compare', before, after, '--assert'])).exit, 1)
  await writeFile(after, JSON.stringify(simulate({ ...config, page: 7 }, 'discard').record))
  assert.equal((await cli(['compare', before, after])).exit, 2)
  await writeFile(after, 'some-private-content')
  const error = await cli(['compare', before, after])
  assert.equal(error.exit, 2)
  assert.doesNotMatch(error.stderr, /some-private-content/)
})
