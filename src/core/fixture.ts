import bs58 from 'bs58'
import { z } from 'zod'

export const FIXTURE = 'solami-accounts-v1'
export const METHOD = 'getProgramAccountsV2'
export const PROGRAM = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA'
export const PAGE_SIZE = 1000
export const PAGE_COUNT = 10
export const TOTAL = PAGE_SIZE * PAGE_COUNT
export const MAX_REQUESTS = 32
export const MAX_ROWS = TOTAL * 2
export const RATE_LIMIT = -32005
export const failurePages = [2, 3, 7] as const

export const scenarioSchema = z.strictObject({
  page: z.literal(failurePages),
  fault: z.enum(['once', 'always', 'none']),
})
export type Scenario = z.infer<typeof scenarioSchema>

export const stepSchema = z.strictObject({
  page: z.int().min(1).max(PAGE_COUNT),
  visit: z.int().min(1).max(MAX_REQUESTS),
  code: z.literal(RATE_LIMIT).nullable(),
})
export type Step = z.infer<typeof stepSchema>

export function scenario(options: Partial<Scenario> = {}): Scenario {
  return scenarioSchema.parse({ page: 3, fault: 'once', ...options })
}

// Synthetic 32-byte identifiers. Vary the prefix for readable examples and
// put the row number in the last four bytes to guarantee uniqueness.
function makeId(row: number): string {
  const bytes = new Uint8Array(32)
  const view = new DataView(bytes.buffer)
  let state = Math.imul(row, 0x9e3779b1)
  for (let offset = 0; offset < 28; offset += 4) {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    view.setUint32(offset, state)
  }
  view.setUint32(28, row)
  return bs58.encode(bytes)
}

let ids: readonly string[] | undefined
export function expectedIds(): readonly string[] {
  return (ids ??= Object.freeze(Array.from({ length: TOTAL }, (_, i) => makeId(i + 1))))
}

export function pageIds(page: number): string[] {
  if (!Number.isInteger(page) || page < 1 || page > PAGE_COUNT) throw new RangeError('Invalid page')
  return expectedIds().slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
}

export function cursorFor(page: number): string | null {
  if (page === 1) return null
  if (!Number.isInteger(page) || page < 2 || page > PAGE_COUNT)
    throw new RangeError('Invalid cursor page')
  return expectedIds()[(page - 1) * PAGE_SIZE - 1]!
}

export function pageForCursor(cursor: string | null): number | undefined {
  for (let page = 1; page <= PAGE_COUNT; page++) {
    if (cursorFor(page) === cursor) return page
  }
}

// A scenario is keyed by the requested cursor, not by the global request
// number. Starting over does not re-arm a one-shot failure.
export function nextStep(config: Scenario, previous: readonly Step[], page: number): Step {
  if (previous.length >= MAX_REQUESTS) throw new Error('Request budget exhausted')
  if (page !== 1 && !previous.some((s) => s.page === page - 1 && s.code === null)) {
    throw new Error('Cursor was never issued in this run')
  }
  const visit = previous.filter((s) => s.page === page).length + 1
  const fails =
    config.page === page && (config.fault === 'always' || (config.fault === 'once' && visit === 1))
  return { page, visit, code: fails ? RATE_LIMIT : null }
}
