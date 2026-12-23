import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { McpError } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { agentTask } from '../core/agent.js'
import {
  FIXTURE,
  PROGRAM,
  METHOD,
  PAGE_SIZE,
  TOTAL,
  MAX_REQUESTS,
  MAX_ROWS,
  RATE_LIMIT,
  failurePages,
  scenarioSchema,
} from '../core/fixture.js'
import { IDLE_MS, type LocalRun } from '../node/server.js'

const mimeType = 'application/json'
const traceUri = (id: string) => 'ish://runs/' + id + '/trace.json'

function json(uri: URL, data: unknown) {
  return { contents: [{ uri: uri.href, mimeType, text: JSON.stringify(data, null, 2) }] }
}

export function registerContext(server: McpServer, runs: ReadonlyMap<string, LocalRun>) {
  server.registerPrompt(
    'audit_export',
    {
      title: 'Check a Solami account export',
      description:
        'Test the project exporter before and after a recovery change using a one-time rate limit.',
      argsSchema: {
        page: z
          .enum(['2', '3', '7'])
          .optional()
          .describe('First rate-limited page. Defaults to 3.'),
      },
    },
    ({ page }) => ({
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: agentTask(scenarioSchema.shape.page.parse(Number(page ?? 3))),
          },
        },
      ],
    }),
  )

  server.registerResource(
    'fixture-contract',
    'ish://fixture/' + FIXTURE,
    {
      title: 'Account scan fixture',
      description: 'Supported method, SDK parameters, test limits and assertion rules.',
      mimeType,
    },
    (uri) =>
      json(uri, {
        fixture: FIXTURE,
        synthetic: true,
        method: METHOD,
        params: [PROGRAM, { filters: [{ dataSize: 165 }], limit: PAGE_SIZE, encoding: 'base64' }],
        pagination:
          'Start without a cursor. Use the paginationKey from the previous result until it is null.',
        sdk: {
          token: 'local-only',
          rpcBase: 'Use the rpcUrl returned by start_run in the same session.',
        },
        faults: {
          pages: failurePages,
          policies: scenarioSchema.shape.fault.options,
          http: 200,
          code: RATE_LIMIT,
          message: 'Rate limited',
        },
        limits: {
          maxRequests: MAX_REQUESTS,
          maxSubmittedIds: MAX_ROWS,
          idleSeconds: IDLE_MS / 1000,
        },
        verification: {
          expectedUnique: TOTAL,
          rule: 'Submit IDs from the final output. Each expected ID must occur exactly once, the terminal page must be reached and any configured fault must occur. No output means unverified.',
        },
      }),
  )

  server.registerResource(
    'run-trace',
    new ResourceTemplate(traceUri('{runId}'), {
      list: () => ({
        resources: [...runs.keys()].map((id) => ({
          uri: traceUri(id),
          name: 'run-' + id + '.trace.json',
          mimeType,
          description:
            'A trace snapshot from this session. Import the JSON in 200ish to compare it with another run.',
        })),
      }),
    }),
    {
      title: '200ish run trace',
      description: 'A portable trace without credentials, endpoint URLs or raw account IDs.',
      mimeType,
    },
    (uri, { runId }) => {
      const run = typeof runId === 'string' ? runs.get(runId) : undefined
      if (!run) throw new McpError(-32002, 'Unknown or expired 200ish run')
      return json(uri, run.inspect())
    },
  )
}
