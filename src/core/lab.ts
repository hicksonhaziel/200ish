import { z } from 'zod'
import { scenarioSchema } from './fixture.js'
import { traceSchema } from './report.js'

// The local UI can choose a predefined exporter or reserve a fixture for a test.
// Never accept shell commands, files or user-provided upstream URLs here.
export const strategies = z.enum(['keep', 'discard', 'append', 'stop', 'project'])
export type Strategy = z.infer<typeof strategies>
const id = z.uuid()
export const labAction = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('status') }),
  z.strictObject({ action: z.literal('begin'), strategy: strategies, scenario: scenarioSchema }),
  z.strictObject({ action: z.literal('stop'), id }),
  z.strictObject({ action: z.literal('csv'), id }),
])
export type LabAction = z.infer<typeof labAction>
const labResult = z.strictObject({
  id,
  strategy: strategies,
  state: z.enum(['active', 'complete', 'stopped', 'expired', 'error']),
  record: traceSchema,
})
export type LabResult = z.infer<typeof labResult>
export const labSnapshot = z.strictObject({
  current: labResult.nullable(),
  previous: labResult.nullable(),
  rpcUrl: z
    .string()
    .regex(/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/[a-f0-9]{32}\/sol$/)
    .nullable(),
})
export type LabSnapshot = z.infer<typeof labSnapshot>
