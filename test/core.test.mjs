import { test } from 'node:test'
import assert from 'node:assert/strict'
import bs58 from 'bs58'
import {
  TOTAL,
  expectedIds,
  cursorFor,
  pageForCursor,
  scenario,
  nextStep,
  MAX_ROWS,
} from '../dist/core/fixture.js'
import { checkIds, assess, compare, trace, traceSchema } from '../dist/core/report.js'
import { simulate } from '../dist/core/simulate.js'

test('v1 fixes the synthetic IDs and binds each cursor to a page', () => {
  const ids = expectedIds()
  assert.equal(new Set(ids).size, TOTAL)
  assert.equal(ids[0], '6Tt4uJHsGYesmxocyxNMrKcAsrrRjX6aeYy4f5bkKoyS')
  assert.equal(ids.at(-1), 'Ep5rMtZGKjkV2R3HJz69HghcMiphh1uyFzCdagdDezWs')
  assert.equal(bs58.decode(ids[0]).length, 32)
  for (let page = 1; page <= 10; page++) assert.equal(pageForCursor(cursorFor(page)), page)
  assert.equal(pageForCursor('unknown'), undefined)
  assert.throws(() => nextStep(scenario(), [], 3), /never issued/)
  assert.throws(() => scenario({ page: 4 }))
})

for (const page of [2, 3, 7]) {
  test('page ' + page + ' produces identical requests and different output', () => {
    const opts = scenario({ page })
    const bad = simulate(opts, 'keep')
    const good = simulate(opts, 'discard')
    const extra = (page - 1) * 1000
    const diff = compare(bad.record, good.record)
    assert.equal(diff.sameRequests, true)
    assert.equal(diff.before.requests, 10 + page)
    assert.equal(diff.before.verdict, 'failed')
    assert.equal(diff.after.verdict, 'passed')
    assert.equal(bad.ids.length, TOTAL)
    assert.equal(bad.record.output.missing, Math.min(extra, TOTAL - extra))
    assert.equal(bad.record.output.repeated, Math.min(extra, TOTAL - extra))
    assert.deepEqual(bad.record.output.firstRepeat, { original: 1, repeat: extra + 1 })
    assert.deepEqual(good.ids, expectedIds())
    assert.equal(bad.sourceRequests.length, 10)
    assert.equal(simulate(opts, 'append').ids.length, TOTAL + extra)
    assert.equal(simulate(opts, 'retry-page').record.steps.length, 11)
    assert.equal(simulate(opts, 'stop').record.output, null)
  })
}

test('the comparator accepts reordered output and flags a same-length substitution', () => {
  assert.equal(
    assess(
      trace(
        scenario(),
        simulate(scenario(), 'discard').record.steps,
        checkIds([...expectedIds()].reverse()),
      ),
    ).verdict,
    'passed',
  )
  const output = checkIds(expectedIds().with(4, 'something-else'))
  assert.equal(output.firstMissing, 5)
  assert.equal(output.firstUnexpected, 5)
  assert.equal(output.unique, TOTAL)
  assert.equal(output.inOrder, false)
  assert.equal(output.unexpected, 1)
  assert.equal(output.repeated, 0)
  assert.equal(JSON.stringify(output).includes('something-else'), false)
  assert.equal(checkIds([]).missing, TOTAL)
  assert.throws(() => checkIds(Array(MAX_ROWS + 1).fill('x')))
})

test('no output never passes, even with all pages, and a fabricated result alone cannot pass', () => {
  const record = simulate(scenario(), 'discard').record
  assert.equal(assess({ ...record, output: null }).verdict, 'unverified')
  assert.equal(assess({ ...record, steps: [] }).verdict, 'failed')
  assert.equal(assess(simulate(scenario({ fault: 'none' }), 'keep').record).verdict, 'passed')
  assert.equal(simulate(scenario({ fault: 'always' }), 'discard').record.output, null)
})

test('trace import rejects unknown fields, bad counts, impossible histories and mismatched comparisons', () => {
  const record = simulate(scenario(), 'keep').record
  assert.deepEqual(traceSchema.parse(JSON.parse(JSON.stringify(record))), record)
  for (const bad of [
    { ...record, token: 'secret' },
    { ...record, steps: record.steps.slice(1) },
    { ...record, output: { ...record.output, rows: 2222 } },
    { ...record, steps: record.steps.with(2, { page: 3, visit: 1, code: null }) },
    { ...record, steps: record.steps.with(0, { ...record.steps[0], url: 'untrusted' }) },
  ])
    assert.equal(traceSchema.safeParse(bad).success, false)
  assert.throws(() => compare(record, simulate(scenario({ page: 7 }), 'keep').record))
})
