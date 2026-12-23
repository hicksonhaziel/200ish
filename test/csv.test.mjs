import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyzeCsv, parseAccountCsv } from '200ish'
import { csvColumns } from '../dist/core/csv.js'
import { expectedIds } from '../dist/core/fixture.js'
import { simulate, toCsv } from '../dist/core/simulate.js'

test('quoted CSV fields, embedded newlines, a UTF-8 BOM and CRLF preserve data positions', () => {
  const csv = '\uFEFFnote,"address",balance\r\n"red, blue",abc,0003\r\n"line\r\ntwo","abc",0\r\n'
  assert.deepEqual(csvColumns(csv), ['note', 'address', 'balance'])
  assert.deepEqual(parseAccountCsv(csv, 'address'), ['abc', 'abc'])
  assert.deepEqual(parseAccountCsv('pubkey\nabc'), ['abc'])
  assert.deepEqual(parseAccountCsv('pubkey\n'), [])
  const missing = analyzeCsv('pubkey\n').report
  assert.equal(missing.complete, false)
  assert.equal(missing.output.missing, 10000)
})

test('a sorted file matches the fixture while a same-length substitution loses an ID', () => {
  const reversed = [...expectedIds()].reverse()
  const clean = analyzeCsv(toCsv(reversed)).report
  assert.equal(clean.complete, true)
  assert.equal(clean.output.inOrder, false)
  assert.ok(clean.pages.every((p) => p.present === 1000))
  reversed[0] = 'user-specific-value'
  reversed[1] = 'user-specific-value'
  reversed[3] = reversed[2]
  reversed[4] = reversed[2]
  const result = analyzeCsv(toCsv(reversed))
  assert.equal(result.report.complete, false)
  assert.equal(result.report.output.unexpected, 1)
  assert.equal(result.report.output.repeated, 3)
  assert.deepEqual(result.unexpected, [{ row: 1 }])
  assert.deepEqual(result.repeats, [
    { row: 2, original: 1, page: null },
    { row: 4, original: 3, page: 10 },
    { row: 5, original: 3, page: 10 },
  ])
  assert.equal(result.missing.length, 4)
  assert.equal(result.report.pages[9].missing, 4)
  assert.equal(result.report.pages[9].repeated, 2)
  assert.doesNotMatch(JSON.stringify(result), /user-specific-value/)
})

test('offline file coverage agrees with all three simulated exports', () => {
  for (const page of [2, 3, 7]) {
    const result = simulate({ page, fault: 'once' }, 'keep')
    const a = analyzeCsv(toCsv(result.ids))
    assert.equal(a.report.complete, false)
    assert.deepEqual(a.report.output, result.record.output)
    assert.equal(a.repeats.length, a.report.output.repeated)
    assert.equal(a.missing.length, a.report.output.missing)
    assert.deepEqual(
      a.report.pages.filter((p) => p.missing).map((p) => p.page),
      page === 2 ? [10] : page === 3 ? [9, 10] : [7, 8, 9, 10],
    )
  }
})

test('ambiguous, invalid and over-budget inputs are rejected without echoing their values', () => {
  for (const [text, reason] of [
    ['secret\nprivate\n', /Column not found/],
    ['pubkey,pubkey\none,two', /more than once/],
    ['pubkey,org\nvalue', /Wrong column count/],
    ['pubkey\n"private', /quoting/],
    ['pubkey\n\nxyz', /Missing or oversized/],
    ['pubkey\n' + 'key\n'.repeat(20001), /20,000/],
    ['pubkey\n' + 'x'.repeat(3 * 1024 * 1024), /3 MiB/],
  ])
    assert.throws(() => parseAccountCsv(text), reason)
})
