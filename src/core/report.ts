import { z } from 'zod'
import {
  FIXTURE,
  MAX_REQUESTS,
  MAX_ROWS,
  PAGE_COUNT,
  TOTAL,
  expectedIds,
  nextStep,
  scenarioSchema,
  stepSchema,
  type Scenario,
  type Step,
} from './fixture.js'

const row = z.int().min(1).max(MAX_ROWS)
const numberOfRows = z.int().min(0).max(MAX_ROWS)
export const outputSchema = z
  .strictObject({
    rows: numberOfRows,
    unique: numberOfRows,
    missing: z.int().min(0).max(TOTAL),
    repeated: numberOfRows,
    unexpected: numberOfRows,
    firstRepeat: z.strictObject({ original: row, repeat: row }).nullable(),
    firstMissing: z.int().min(1).max(TOTAL).nullable(),
    firstUnexpected: row.nullable(),
    inOrder: z.boolean(),
  })
  .refine(
    (o) =>
      o.rows === o.unique + o.repeated &&
      o.unique === TOTAL - o.missing + o.unexpected &&
      (o.rows === 0) === (o.unique === 0) &&
      (o.firstRepeat !== null) === o.repeated > 0 &&
      (!o.firstRepeat ||
        (o.firstRepeat.original < o.firstRepeat.repeat && o.firstRepeat.repeat <= o.rows)) &&
      (o.firstMissing !== null) === o.missing > 0 &&
      (o.firstUnexpected !== null) === o.unexpected > 0 &&
      (!o.firstUnexpected || o.firstUnexpected <= o.rows) &&
      (!o.inOrder || (o.missing === 0 && o.repeated === 0 && o.unexpected === 0)),
    'Inconsistent output counts',
  )

export type Output = z.infer<typeof outputSchema>

// Distinct unexpected IDs and repeated rows are independent measurements.
// Do not retain the submitted array or put unknown keys in a trace.
export function checkIds(actual: readonly string[]): Output {
  if (actual.length > MAX_ROWS) throw new RangeError('Too many rows')
  const expected = expectedIds()
  const known = new Set(expected)
  const seen = new Map<string, number>()
  let firstRepeat: Output['firstRepeat'] = null
  let firstUnexpected: number | null = null
  let unexpected = 0
  let inOrder = actual.length === expected.length
  for (const [index, key] of actual.entries()) {
    if (typeof key !== 'string' || key.length > 128)
      throw new TypeError('Expected string IDs up to 128 characters')
    if (expected[index] !== key) inOrder = false
    const original = seen.get(key)
    if (original !== undefined) {
      firstRepeat ??= { original, repeat: index + 1 }
    } else {
      seen.set(key, index + 1)
      if (!known.has(key)) {
        unexpected++
        firstUnexpected ??= index + 1
      }
    }
  }
  const missing = TOTAL - (seen.size - unexpected)
  return {
    rows: actual.length,
    unique: seen.size,
    missing,
    repeated: actual.length - seen.size,
    unexpected,
    firstRepeat,
    firstUnexpected,
    firstMissing: missing ? expected.findIndex((k) => !seen.has(k)) + 1 : null,
    inOrder,
  }
}

export const traceSchema = z
  .strictObject({
    fixture: z.literal(FIXTURE),
    source: z.literal('browser').optional(),
    scenario: scenarioSchema,
    steps: z.array(stepSchema).max(MAX_REQUESTS),
    output: outputSchema.nullable(),
  })
  .refine((record) => {
    const previous: Step[] = []
    for (const step of record.steps) {
      try {
        const next = nextStep(record.scenario, previous, step.page)
        if (step.code !== next.code || step.visit !== next.visit) return false
      } catch {
        return false
      }
      previous.push(step)
    }
    return true
  }, 'Inconsistent request history')

export type Trace = z.infer<typeof traceSchema>

export function trace(
  config: Scenario,
  steps: readonly Step[],
  output: Output | null = null,
): Trace {
  return traceSchema.parse({ fixture: FIXTURE, scenario: config, steps, output })
}

// Check recovery separately from the exported IDs. Receiving all pages
// does not prove the application saved the correct data.
export function assess(record: Trace) {
  const faultReached = record.steps.some((step) => step.code !== null)
  const terminalSeen = record.steps.some((step) => step.page === PAGE_COUNT && step.code === null)
  const reasons: string[] = []
  const out = record.output
  if (!terminalSeen) reasons.push('No terminal page')
  if (!faultReached && record.scenario.fault !== 'none') reasons.push('Fault was not reached')
  if (out) {
    if (out.missing) reasons.push(out.missing + ' missing IDs')
    if (out.repeated) reasons.push(out.repeated + ' repeated rows')
    if (out.unexpected) reasons.push(out.unexpected + ' unexpected IDs')
  } else reasons.push('No output submitted')
  const verdict = !out ? 'unverified' : reasons.length ? 'failed' : 'passed'
  return { verdict, faultReached, terminalSeen, reasons } as const
}

export function compare(before: Trace, after: Trace) {
  if (
    before.fixture !== after.fixture ||
    before.scenario.page !== after.scenario.page ||
    before.scenario.fault !== after.scenario.fault
  )
    throw new Error('Run scenarios must match')
  const summarize = (r: Trace) => ({ ...assess(r), requests: r.steps.length, output: r.output })
  return {
    scenario: before.scenario,
    sameRequests:
      before.steps.length === after.steps.length &&
      before.steps.every(
        (step, i) =>
          step.page === after.steps[i]?.page &&
          step.visit === after.steps[i]?.visit &&
          step.code === after.steps[i]?.code,
      ),
    before: summarize(before),
    after: summarize(after),
  }
}

// inspect_run and a single CLI --json result wrap the same trace. Recompute
// the summary and reject unknown fields, including any connection metadata.
const inspectionSchema = z.strictObject({
  record: traceSchema,
  verdict: z.enum(['passed', 'failed', 'unverified']),
  faultReached: z.boolean(),
  terminalSeen: z.boolean(),
  reasons: z.array(z.string().max(100)).max(6),
})

export function parseTraceDocument(text: string): Trace {
  if (new TextEncoder().encode(text).length > 65536) throw new Error('Use a trace up to 64 KiB.')
  let value: unknown
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ''))
  } catch {
    throw new Error('This is not a valid 200ish trace. Paste one JSON object without code fences.')
  }
  if (value && typeof value === 'object' && 'record' in value) {
    const inspection = inspectionSchema.safeParse(value)
    if (inspection.success) {
      const { record, verdict, faultReached, terminalSeen, reasons } = inspection.data
      const actual = assess(record)
      if (
        actual.verdict === verdict &&
        actual.faultReached === faultReached &&
        actual.terminalSeen === terminalSeen &&
        JSON.stringify(actual.reasons) === JSON.stringify(reasons)
      )
        return record
      throw new Error('The supplied verdict does not match the recorded counts or requests.')
    }
  } else {
    const trace = traceSchema.safeParse(value)
    if (trace.success) return trace.data
  }
  throw new Error(
    'This is not a valid 200ish v1 trace. Use a saved trace or the JSON result of inspect_run.',
  )
}
