import { z } from 'zod'
import {
  METHOD,
  PAGE_COUNT,
  PAGE_SIZE,
  PROGRAM,
  RATE_LIMIT,
  cursorFor,
  nextStep,
  pageForCursor,
  pageIds,
  type Scenario,
  type Step,
} from '../core/fixture.js'

export const envelope = z.strictObject({
  jsonrpc: z.literal('2.0'),
  id: z.union([z.string().max(128), z.int()]),
  method: z.string().max(128),
  params: z.unknown(),
})

const parameters = z.tuple([
  z.literal(PROGRAM),
  z.strictObject({
    filters: z.tuple([z.strictObject({ dataSize: z.literal(165) })]),
    limit: z.literal(PAGE_SIZE),
    encoding: z.literal('base64'),
    commitment: z.literal('confirmed').optional(),
    paginationKey: z.string().max(64).nullish(),
  }),
])

export function rpcError(id: string | number | null, code: number, message: string) {
  return { jsonrpc: '2.0', id, error: { code, message } }
}

const account = {
  lamports: 2039280,
  owner: PROGRAM,
  data: [Buffer.alloc(165).toString('base64'), 'base64'],
  executable: false,
  rentEpoch: 0,
  space: 165,
}

export function handleRpc(config: Scenario, steps: Step[], body: unknown) {
  const request = envelope.safeParse(body)
  if (!request.success) return rpcError(null, -32600, 'Expected a single JSON-RPC 2.0 request')
  const { id, method, params } = request.data
  if (method !== METHOD) return rpcError(id, -32601, 'Fixture supports only ' + METHOD)
  const parsed = parameters.safeParse(params)
  if (!parsed.success)
    return rpcError(id, -32602, 'Expected Token program, dataSize 165, base64 and limit 1000')
  const page = pageForCursor(parsed.data[1].paginationKey ?? null)
  if (!page) return rpcError(id, -32602, 'Unknown pagination key')
  let step: Step
  try {
    step = nextStep(config, steps, page)
  } catch {
    return rpcError(id, -32602, 'Cursor was not issued in this run')
  }
  steps.push(step)
  if (step.code === RATE_LIMIT) return rpcError(id, RATE_LIMIT, 'Rate limited')
  return {
    jsonrpc: '2.0',
    id,
    result: {
      context: { slot: 361204882, apiVersion: '2.3.0' },
      value: {
        accounts: pageIds(page).map((pubkey) => ({ pubkey, account })),
        paginationKey: page < PAGE_COUNT ? cursorFor(page + 1) : null,
      },
    },
  }
}
