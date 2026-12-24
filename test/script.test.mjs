import assert from 'node:assert/strict'
import test from 'node:test'
import { openReadScript } from '200ish'

const read = { method: 'getSlot', params: [{ commitment: 'finalized' }] }
const request = (run, body = read, headers = {}) =>
  fetch(run.rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...body }),
  })

test('script matches each request and distinguishes rate limits, nulls and incorrect IDs', async (t) => {
  const run = await openReadScript([
    { ...read, rateLimit: true },
    { ...read, result: null },
    { ...read, result: 42, responseId: 999 },
  ])
  t.after(() => run.close())
  assert.throws(run.assertComplete, /saw 0/)
  const response = await request(run)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), {
    jsonrpc: '2.0',
    id: 1,
    error: { code: -32005, message: 'Rate limited' },
  })
  assert.deepEqual(await (await request(run, { ...read, id: 'a' })).json(), {
    jsonrpc: '2.0',
    id: 'a',
    result: null,
  })
  assert.deepEqual(await (await request(run)).json(), { jsonrpc: '2.0', id: 999, result: 42 })
  run.assertComplete()
  const history = run.inspect()
  assert.deepEqual(history[2], { method: 'getSlot', requestId: 1, responseId: 999, code: null })
  history.pop()
  assert.equal(run.inspect().length, 3)
  assert.equal((await request(run)).status, 409)
  assert.throws(run.assertComplete, /Unexpected/)
})

test('script refuses writes, wrong reads, credentials and browser requests', async (t) => {
  await assert.rejects(openReadScript([{ method: 'sendTransaction', params: [], result: null }]))
  await assert.rejects(openReadScript([{ ...read, result: 1, rateLimit: true }]))
  await assert.rejects(openReadScript([]))
  for (const [body, headers, status] of [
    [{ ...read, params: [] }, {}, 409],
    [{ ...read, method: 'getBlock' }, {}, 409],
    [read, { 'x-api-key': 'dummy' }, 403],
    [read, { origin: 'http://localhost' }, 403],
  ]) {
    const run = await openReadScript([{ ...read, result: 42 }])
    t.after(() => run.close())
    assert.equal((await request(run, body, headers)).status, status)
    assert.deepEqual(run.inspect(), [])
    assert.throws(run.assertComplete, /Unexpected/)
  }
})
