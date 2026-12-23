import { test } from 'node:test'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

async function session(t) {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ['dist/cli.js', 'mcp'],
    stderr: 'pipe',
  })
  const client = new Client({ name: '200ish-test', version: '1.0.0' })
  await client.connect(transport)
  t.after(() => client.close())
  const tools = await client.listTools()
  const call = (name, args = {}) => client.callTool({ name, arguments: args })
  async function ok(name, args) {
    const result = await call(name, args)
    assert.ok(!result.isError, result.content[0].text)
    assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text))
    return result.structuredContent
  }
  return { call, ok, client, tools }
}

function projectTest(rpcUrl, bug) {
  return new Promise((resolve) =>
    execFile(
      process.execPath,
      ['--test', 'examples/export/export.test.mjs'],
      {
        env: {
          ...process.env,
          NODE_TEST_CONTEXT: undefined,
          ISH_RPC_URL: rpcUrl,
          ISH_DEMO_BUG: bug ? '1' : '0',
        },
        timeout: 30000,
      },
      (error, stdout, stderr) => resolve({ exit: error?.code ?? (error ? 2 : 0), stdout, stderr }),
    ),
  )
}

test('an MCP session can hand endpoints to project tests and compare the finished files', async (t) => {
  const { ok, call, tools, client } = await session(t)
  assert.deepEqual(tools.tools.map((tool) => tool.name).sort(), [
    'close_run',
    'compare_runs',
    'inspect_run',
    'run_example',
    'start_run',
  ])
  assert.ok(tools.tools.every((tool) => tool.outputSchema))
  const [a, b] = await Promise.all([ok('start_run'), ok('start_run', { page: 3, fault: 'once' })])
  assert.notEqual(a.rpcUrl, b.rpcUrl)
  assert.deepEqual(a.scenario, b.scenario)
  assert.equal((await ok('inspect_run', { runId: a.runId })).verdict, 'unverified')
  const failed = await projectTest(a.rpcUrl, true)
  assert.equal(failed.exit, 1, failed.stderr)
  assert.match(failed.stdout, /2000 missing/)
  assert.equal((await ok('inspect_run', { runId: b.runId })).record.steps.length, 0)
  const passed = await projectTest(b.rpcUrl, false)
  assert.equal(passed.exit, 0, passed.stdout + passed.stderr)
  const diff = await ok('compare_runs', { before: a.runId, after: b.runId })
  assert.equal(diff.sameRequests, true)
  assert.equal(diff.before.verdict, 'failed')
  assert.deepEqual(diff.before.output.firstRepeat, { original: 1, repeat: 2001 })
  assert.equal(diff.after.verdict, 'passed')
  assert.equal(diff.after.output.unique, 10000)
  assert.doesNotMatch(JSON.stringify(diff), /127\.0\.0\.1|api_key/)
  assert.deepEqual(await ok('close_run', { runId: a.runId }), { closed: true })
  assert.deepEqual(await ok('close_run', { runId: a.runId }), { closed: false })
  assert.equal((await call('inspect_run', { runId: a.runId })).isError, true)
  await assert.rejects(fetch(a.rpcUrl))
  await client.close()
  await assert.rejects(fetch(b.rpcUrl))
})

test('the sample is labeled and the MCP server bounds input, comparisons and run count', async (t) => {
  const { ok, call } = await session(t)
  const example = await ok('run_example', { page: 7 })
  assert.equal(example.source, 'bundled-example')
  assert.equal(example.before.requests, 17)
  assert.equal(example.before.output.missing, 4000)
  assert.equal(example.after.verdict, 'passed')
  for (const args of [{ page: 9 }, { url: 'unused' }, { command: 'unused' }, { passed: true }]) {
    assert.equal((await call('start_run', args)).isError, true)
  }
  assert.equal((await call('inspect_run', { runId: randomUUID() })).isError, true)
  const a = await ok('start_run')
  const b = await ok('start_run', { page: 2 })
  assert.equal((await call('compare_runs', { before: a.runId, after: b.runId })).isError, true)
  assert.equal((await call('compare_runs', { before: a.runId, after: a.runId })).isError, true)
  const more = await Promise.all(Array.from({ length: 8 }, () => call('start_run')))
  assert.equal(more.filter((r) => r.isError).length, 2)
  await ok('close_run', { runId: b.runId })
  assert.ok((await ok('start_run')).runId)
})
