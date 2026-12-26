import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { FIXTURE, METHOD, TOTAL, scenarioSchema, type Scenario } from '../core/fixture.js'
import { assess, compare, outputSchema, traceSchema } from '../core/report.js'
import { registerContext } from './context.js'
import { captureExample } from '../node/example.js'
import { IDLE_MS, openCase, type LocalRun } from '../node/server.js'

const { version } = createRequire(import.meta.url)('../../package.json') as { version: string }
const runId = z.uuid()
const oneRun = z.strictObject({ runId })
const page = scenarioSchema.shape.page.default(3)
const fault = scenarioSchema.shape.fault.default('once')
const verdict = {
  verdict: z.enum(['passed', 'failed', 'unverified']),
  reasons: z.array(z.string()),
  faultReached: z.boolean(),
  terminalSeen: z.boolean(),
}
const summary = z.strictObject({ ...verdict, requests: z.int(), output: outputSchema.nullable() })
const comparison = {
  scenario: scenarioSchema,
  sameRequests: z.boolean(),
  before: summary,
  after: summary,
}
const reading = { readOnlyHint: true, openWorldHint: false }
const maxRuns = 8

function result(data: Record<string, unknown>) {
  return {
    structuredContent: data,
    content: [{ type: 'text' as const, text: JSON.stringify(data) }],
  }
}

function fail(message: string) {
  return { isError: true, content: [{ type: 'text' as const, text: message }] }
}

async function reference(config: Scenario) {
  const before = await captureExample(config, 'keep')
  const after = await captureExample(config, 'discard')
  return compare(before.record, after.record)
}

export async function startMcp() {
  const server = new McpServer({ name: '200ish', version })
  const runs = new Map<string, LocalRun>()
  registerContext(server, runs)
  let pending = 0
  let closing = false
  const stale = 'Unknown or expired run. Start a new run in this MCP session.'

  server.registerTool(
    'start_run',
    {
      title: 'Start a local Solami fixture',
      description:
        'Create a single-use synthetic getProgramAccountsV2 endpoint. Run your own exporter via the host and submit final IDs using the 200ish test helper. Never supply real credentials.',
      inputSchema: z.strictObject({ page, fault }),
      outputSchema: z.strictObject({
        runId,
        rpcUrl: z.string(),
        fixture: z.literal(FIXTURE),
        method: z.literal(METHOD),
        expected: z.literal(TOTAL),
        scenario: scenarioSchema,
        idleSeconds: z.int(),
        instructions: z.string(),
      }),
      annotations: { openWorldHint: false, destructiveHint: false, readOnlyHint: false },
    },
    async (config) => {
      if (closing || runs.size + pending >= maxRuns)
        return fail('No free run slots. Close a run first.')
      pending++
      try {
        const id = randomUUID()
        const run = await openCase(config, {
          onExpire: () => {
            if (runs.delete(id) && !closing) server.sendResourceListChanged()
          },
        })
        if (closing) {
          await run.close()
          return fail('Session ended')
        }
        runs.set(id, run)
        server.sendResourceListChanged()
        return result({
          runId: id,
          rpcUrl: run.rpcUrl,
          scenario: config,
          fixture: FIXTURE,
          method: METHOD,
          expected: TOTAL,
          idleSeconds: IDLE_MS / 1000,
          instructions:
            'Set ISH_RPC_URL for the project test only. Use local-only as the dummy SDK token. Submit final public keys with attachCase(process.env.ISH_RPC_URL).assertOutput(ids), then inspect_run. Do not share the URL.',
        })
      } finally {
        pending--
      }
    },
  )

  server.registerTool(
    'inspect_run',
    {
      title: 'Inspect the recorded requests and output',
      description:
        'Get page visits and export integrity counts. No submitted output means unverified, even if the final page was served.',
      inputSchema: oneRun,
      outputSchema: z.strictObject({ record: traceSchema, ...verdict }),
      annotations: reading,
    },
    ({ runId }) => {
      const run = runs.get(runId)
      if (!run) return fail(stale)
      const record = run.inspect()
      return result({ record, ...assess(record) })
    },
  )

  server.registerTool(
    'review_trace',
    {
      title: 'Review a saved 200ish trace',
      description:
        'Read the JSON object from Save trace, or the record field of inspect_run. Supply a second trace as after to compare a fix. Does not run the project or verify the original file. Never send endpoint URLs, credentials or raw IDs.',
      inputSchema: z.strictObject({ trace: traceSchema, after: traceSchema.optional() }),
      outputSchema: z.strictObject({
        evidence: z.literal('recorded-counts'),
        source: z.enum(['browser', 'local']),
        scenario: scenarioSchema,
        result: summary,
        comparison: z.strictObject(comparison).optional(),
      }),
      annotations: reading,
    },
    ({ trace, after }) => {
      try {
        return result({
          evidence: 'recorded-counts',
          source: trace.source ?? 'local',
          scenario: trace.scenario,
          result: { ...assess(trace), requests: trace.steps.length, output: trace.output },
          ...(after ? { comparison: compare(trace, after) } : {}),
        })
      } catch {
        return fail('Use matching failure pages and fault policies.')
      }
    },
  )

  server.registerTool(
    'compare_runs',
    {
      title: 'Compare two runs under the same fault',
      description:
        'Compare page history and export counts from two distinct runs with matching scenarios.',
      inputSchema: z.strictObject({ before: runId, after: runId }),
      outputSchema: z.strictObject(comparison),
      annotations: reading,
    },
    ({ before, after }) => {
      if (before === after) return fail('Choose two different runs.')
      const left = runs.get(before),
        right = runs.get(after)
      if (!left || !right) return fail(stale)
      try {
        return result(compare(left.inspect(), right.inspect()))
      } catch {
        return fail('Use matching failure pages and fault policies.')
      }
    },
  )

  server.registerTool(
    'close_run',
    {
      title: 'Release a local run',
      description:
        'Close a loopback fixture and forget its in-memory trace. Compare first if needed.',
      inputSchema: oneRun,
      outputSchema: z.strictObject({ closed: z.boolean() }),
      annotations: {
        openWorldHint: false,
        destructiveHint: true,
        readOnlyHint: false,
        idempotentHint: true,
      },
    },
    async ({ runId }) => {
      const run = runs.get(runId)
      if (runs.delete(runId)) server.sendResourceListChanged()
      await run?.close()
      return result({ closed: !!run })
    },
  )

  server.registerTool(
    'run_example',
    {
      title: 'Run the bundled SDK demonstration',
      description:
        'Compare the two built-in synthetic exporters. This exercises the installed Solami SDK only. It never runs or verifies project code.',
      inputSchema: z.strictObject({ page }),
      outputSchema: z.strictObject({ source: z.literal('bundled-example'), ...comparison }),
      annotations: { openWorldHint: false, destructiveHint: false, readOnlyHint: false },
    },
    async ({ page }) => {
      if (closing || runs.size + pending >= maxRuns)
        return fail('No free run slots. Close a run first.')
      pending++
      try {
        return result({ source: 'bundled-example', ...(await reference({ page, fault: 'once' })) })
      } finally {
        pending--
      }
    },
  )

  async function shutdown() {
    if (closing) return
    closing = true
    await Promise.all([...runs.values()].map((run) => run.close()))
    runs.clear()
    await server.close()
  }
  process.stdin.once('end', shutdown)
  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
  server.server.onclose = () => {
    void shutdown()
  }
  await server.connect(new StdioServerTransport())
}
