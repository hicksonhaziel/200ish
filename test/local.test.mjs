import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import http from 'node:http'
import { openCase, attachCase, OutputError, assess, PROGRAM, METHOD } from '../dist/index.js'
import { exportAccounts, readExport } from '../dist/node/exporter.js'
import { scenario, cursorFor, expectedIds, MAX_REQUESTS } from '../dist/core/fixture.js'
import { simulate } from '../dist/core/simulate.js'

async function fixture(t, config, options) {
  const run = await openCase(config, options)
  t.after(run.close)
  return run
}

function request(page = 1) {
  return {
    id: 'ref-' + page,
    jsonrpc: '2.0',
    method: METHOD,
    params: [
      PROGRAM,
      {
        limit: 1000,
        filters: [{ dataSize: 165 }],
        encoding: 'base64',
        paginationKey: cursorFor(page),
      },
    ],
  }
}

function post(url, body, headers = {}) {
  return fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  })
}

for (const [page, policy, fault] of [
  [3, 'keep', 'once'],
  [3, 'discard', 'once'],
  [3, 'append', 'once'],
  [2, 'keep', 'once'],
  [7, 'keep', 'once'],
  [3, 'discard', 'none'],
]) {
  test(
    'Solami SDK agrees with the reference client for ' + [page, policy, fault].join(' / '),
    async (t) => {
      const config = scenario({ page, fault })
      const run = await fixture(t, config)
      const ids = readExport(await exportAccounts(run.rpcUrl, policy))
      assert.equal(assess(run.inspect()).verdict, 'unverified')
      assert.equal(assess(run.inspect()).terminalSeen, true)
      const reference = simulate(config, policy)
      assert.deepEqual(ids, reference.ids)
      const client = attachCase(run.rpcUrl)
      if (policy === 'discard') {
        await client.assertOutput(ids)
      } else {
        await assert.rejects(
          client.assertOutput(ids),
          (error) => error instanceof OutputError && error.record.output.firstRepeat.original === 1,
        )
      }
      assert.deepEqual(run.inspect(), reference.record)
      await assert.rejects(client.submitOutput(ids), /409/)
    },
  )
}

test('an SDK iterator throws on the first failure and a persistent limit stops bounded retries', async (t) => {
  for (const [policy, count] of [
    ['stop', 3],
    ['discard', 6],
  ]) {
    const run = await fixture(t, { fault: 'always' })
    await assert.rejects(exportAccounts(run.rpcUrl, policy), {
      name: 'SolamiError',
      code: 'RPC_ERROR',
      message: 'Rate limited',
    })
    assert.equal(run.inspect().steps.length, count)
    assert.equal(run.inspect().output, null)
    assert.equal(assess(run.inspect()).terminalSeen, false)
  }
})

test('JSON-RPC preserves IDs and reports rate limiting inside HTTP 200', async (t) => {
  const run = await fixture(t)
  for (const page of [1, 2, 3, 3]) {
    const response = await post(run.rpcUrl, request(page))
    assert.equal(response.status, 200)
    const data = await response.json()
    assert.equal(data.id, 'ref-' + page)
    if (run.inspect().steps.length === 3) {
      assert.deepEqual(data.error, { code: -32005, message: 'Rate limited' })
      assert.equal('result' in data, false)
    } else {
      assert.equal(data.result.value.accounts.length, 1000)
      assert.equal(data.result.value.paginationKey, cursorFor(page + 1))
    }
  }
  assert.deepEqual(
    run.inspect().steps.map((s) => s.visit),
    [1, 1, 1, 2],
  )
})

test('unsupported calls, invalid cursors and malformed output never mutate the trace', async (t) => {
  const { rpcUrl, inspect } = await fixture(t)
  for (const [body, code] of [
    [[request()], -32600],
    [{ ...request(), method: 'other' }, -32601],
    [request(2), -32602],
    [{ ...request(), params: [] }, -32602],
  ]) {
    assert.equal((await (await post(rpcUrl, body)).json()).error.code, code)
  }
  assert.equal((await post(rpcUrl, request(), { origin: 'http://example.test' })).status, 403)
  assert.equal((await post(rpcUrl, request(), { authorization: 'ignored' })).status, 403)
  assert.equal((await post(rpcUrl + '?api_key=not-allowed', request())).status, 404)
  assert.equal((await post(rpcUrl, 'x'.repeat(8192))).status, 413)
  assert.equal((await post(rpcUrl.replace(/sol$/, 'output'), { ids: [null] })).status, 400)
  assert.equal(inspect().steps.length, 0)
  assert.equal(inspect().output, null)
})

test('only exact loopback URLs are accepted and output submissions never follow redirects', async (t) => {
  for (const url of [
    'http://localhost:9000',
    'https://example.test',
    'http://127.0.0.1:8989/anything',
    'file:///tmp/local',
  ]) {
    assert.throws(() => attachCase(url), /loopback/)
    await assert.rejects(exportAccounts(url), /loopback/)
  }
  let calls = 0
  const server = http
    .createServer((req, res) => {
      calls++
      res.writeHead(307, { location: '/different' }).end()
    })
    .listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  await assert.rejects(
    attachCase(
      'http://127.0.0.1:' + server.address().port + '/' + 'a'.repeat(32) + '/sol',
    ).submitOutput([]),
  )
  assert.equal(calls, 1)
})

test('run lifetimes, request caps and submission scope are bounded', async (t) => {
  const first = await fixture(t)
  const second = await fixture(t)
  const wrongKey = new URL(first.rpcUrl).origin + new URL(second.rpcUrl).pathname
  assert.equal((await post(wrongKey, request())).status, 404)
  for (let i = 0; i < MAX_REQUESTS; i++) await (await post(first.rpcUrl, request())).arrayBuffer()
  assert.equal((await post(first.rpcUrl, request())).status, 429)
  assert.equal(first.inspect().steps.length, MAX_REQUESTS)
  const submitted = await second.submitOutput(expectedIds())
  assert.equal(assess(submitted).verdict, 'failed')
  assert.equal(assess(first.inspect()).verdict, 'unverified')
  await first.close()
  await assert.rejects(post(first.rpcUrl, request()))
  const expired = Promise.withResolvers()
  const brief = await fixture(t, {}, { idleMs: 50, onExpire: expired.resolve })
  await expired.promise
  await assert.rejects(post(brief.rpcUrl, request()))
})
