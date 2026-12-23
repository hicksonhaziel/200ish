import { test } from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as wait } from 'node:timers/promises'
import { request } from 'node:http'
import { attachCase, assess, compare, analyzeCsv } from '200ish'
import { exportAccounts, readExport } from '200ish/example'
import { labSnapshot } from '../dist/core/lab.js'
import { openLab } from '../dist/node/lab.js'

const html = '<html><head></head><body><script type="module"></script></body></html>'
const begin = (strategy, fault = 'once', page = 3) => ({
  action: 'begin',
  strategy,
  scenario: { page, fault },
})
const status = { action: 'status' }

async function session(t, idleMs) {
  const lab = await openLab({ html, idleMs })
  t.after(lab.close)
  const page = await fetch(lab.url)
  assert.equal(page.headers.get('cache-control'), 'no-store')
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const source = await page.text()
  const nonce = source.match(/name="200ish-lab" content="(\w+)"/)[1]
  assert.equal(nonce.length, 48)
  const scriptNonce = source.match(/script nonce="([^"]+)"/)[1]
  assert.ok(page.headers.get('content-security-policy').includes("'nonce-" + scriptNonce + "'"))
  const post = (action, options = {}) =>
    fetch(lab.url + '/api', {
      method: 'POST',
      body: JSON.stringify(action),
      headers: {
        'content-type': 'application/json',
        origin: lab.url,
        'x-200ish-lab': nonce,
        ...options,
      },
    })
  const read = async (action = status) => {
    const response = await post(action)
    assert.equal(response.status, 200)
    const snapshot = labSnapshot.parse(await response.json())
    assert.ok(!JSON.stringify(snapshot).includes(nonce))
    return snapshot
  }
  const run = async (scenario) => {
    let data = await read(scenario)
    for (let i = 0; i < 300 && data.current.state === 'active'; i++) {
      await wait(50)
      data = await read()
    }
    assert.equal(data.current.state, 'complete')
    return data
  }
  return { ...lab, post, read, run }
}

test('lab compares actual SDK output, serves its original CSV and keeps the run URL private', async (t) => {
  const { read, run, post } = await session(t)
  assert.deepEqual(await read(), { current: null, previous: null, rpcUrl: null })
  const broken = await run(begin('keep'))
  assert.equal(broken.rpcUrl, null)
  assert.equal(broken.current.record.steps.length, 13)
  assert.equal(assess(broken.current.record).verdict, 'failed')
  const file = { action: 'csv', id: broken.current.id }
  const response = await post(file)
  assert.equal(response.status, 200)
  assert.deepEqual(analyzeCsv(await response.text()).report.output, broken.current.record.output)
  const fixed = await run(begin('discard'))
  assert.deepEqual(fixed.previous, broken.current)
  const diff = compare(fixed.previous.record, fixed.current.record)
  assert.equal(diff.sameRequests, true)
  assert.equal(diff.after.verdict, 'passed')
  assert.equal((await post(file)).status, 404)
  assert.doesNotMatch(JSON.stringify(fixed), /127\.0\.0\.1|local-only|api_key/)
})

test('persistent and stopped SDK scans stay unverified, control and append have distinct outcomes', async (t) => {
  const { run, post } = await session(t)
  for (const [policy, fault, verdict, length] of [
    ['discard', 'always', 'unverified', 4],
    ['stop', 'once', 'unverified', 2],
    ['keep', 'none', 'passed', 10],
    ['append', 'once', 'failed', 12],
  ]) {
    const { current } = await run(begin(policy, fault, 2))
    assert.equal(assess(current.record).verdict, verdict)
    assert.equal(current.record.steps.length, length)
    if (!current.record.output)
      assert.equal((await post({ action: 'csv', id: current.id })).status, 404)
  }
})

test('project records progress, waits for final IDs, revokes the URL and never serves project files', async (t) => {
  const { read, post } = await session(t)
  const start = await read(begin('project', 'once', 7))
  const run = attachCase(start.rpcUrl)
  const csv = await exportAccounts(run.rpcUrl)
  const progress = await read()
  assert.equal(progress.current.record.steps.length, 17)
  assert.equal(progress.current.state, 'active')
  assert.equal(assess(progress.current.record).verdict, 'unverified')
  const record = await run.assertOutput(readExport(csv))
  const result = await read()
  assert.deepEqual(result.current.record, record)
  assert.equal(result.current.state, 'complete')
  assert.equal(result.rpcUrl, null)
  assert.equal((await post({ action: 'csv', id: result.current.id })).status, 404)
  await assert.rejects(run.submitOutput([]))
})

test('competing starts, late stop commands, expiry and shutdown cannot affect another run', async (t) => {
  const { post, read, close } = await session(t)
  const responses = await Promise.all([post(begin('project')), post(begin('project'))])
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409])
  const first = await read()
  const stop = { action: 'stop', id: first.current.id }
  assert.equal((await read(stop)).current.state, 'stopped')
  await assert.rejects(attachCase(first.rpcUrl).submitOutput([]))
  const second = await read(begin('project'))
  assert.equal((await post(stop)).status, 409)
  assert.equal((await read()).current.id, second.current.id)
  await close()
  await assert.rejects(attachCase(second.rpcUrl).submitOutput([]))
  await assert.rejects(read())
  const short = await session(t, 60)
  await short.read(begin('project'))
  await wait(100)
  const expired = await short.read()
  assert.equal(expired.current.state, 'expired')
  assert.equal(expired.rpcUrl, null)
})

test('lab requires the bound host, matching origin, private header and small, closed JSON actions', async (t) => {
  const { url, post, read } = await session(t)
  const invalidHost = await new Promise((resolve, reject) => {
    request(url, { headers: { host: 'elsewhere.invalid' } }, (r) => {
      r.resume()
      resolve(r.statusCode)
    })
      .on('error', reject)
      .end()
  })
  assert.equal(invalidHost, 403)
  assert.equal((await fetch(url + '/?config=other')).status, 404)
  assert.equal((await fetch(url + '/api')).status, 405)
  for (const headers of [
    { origin: 'null' },
    { origin: 'https://elsewhere.invalid' },
    { 'x-200ish-lab': 'wrong' },
    { authorization: 'Bearer bogus' },
    { 'sec-fetch-site': 'cross-site' },
  ]) {
    const response = await post(begin('project'), headers)
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('access-control-allow-origin'), null)
  }
  assert.equal((await post(status, { 'content-type': 'text/plain' })).status, 415)
  assert.equal((await post('x'.repeat(1024))).status, 413)
  for (const action of [
    begin('unknown'),
    begin('keep', 'once', 4),
    { ...begin('project'), command: 'unexpected' },
    { ...status, url: 'https://elsewhere.invalid' },
    { action: 'read', path: 'anything' },
  ]) {
    assert.equal((await post(action)).status, 400)
  }
  assert.equal((await read()).current, null)
})
