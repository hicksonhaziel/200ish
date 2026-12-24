// Exercise the real stdio transport, including the SDK, without registering
// a server in the user's editor or printing an endpoint.
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { z } from 'zod'

export async function checkMcp(cli: string) {
  const client = new Client({ name: '200ish-setup', version: '1.0.0' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [cli, 'mcp'],
    stderr: 'pipe',
  })
  try {
    await client.connect(transport, { timeout: 30000 })
    const { tools } = await client.listTools()
    for (const name of [
      'start_run',
      'inspect_run',
      'compare_runs',
      'close_run',
      'run_example',
      'review_trace',
    ]) {
      assert.ok(
        tools.some((t) => t.name === name),
        'Missing tool ' + name,
      )
    }
    console.log('Connected over stdio · ' + tools.length + ' tools')
    const result = await client.callTool({ name: 'run_example', arguments: { page: 3 } })
    assert.ok(!result.isError, 'SDK example failed. Run npm ci in the 200ish checkout.')
    const example = z
      .object({
        source: z.string(),
        before: z.object({ verdict: z.string(), output: z.object({ missing: z.number() }) }),
        after: z.object({ verdict: z.string(), output: z.object({ unique: z.number() }) }),
      })
      .parse(result.structuredContent)
    assert.equal(example.source, 'bundled-example')
    assert.equal(example.before.verdict, 'failed')
    assert.equal(example.before.output.missing, 2000)
    assert.equal(example.after.verdict, 'passed')
    assert.equal(example.after.output.unique, 10000)
    console.log('SDK example · 2,000 missing before restart cleanup · 10,000 unique after')
  } finally {
    await client.close()
  }
}
