import { test } from 'node:test'
import { traceSchema, parseTraceDocument, PROGRAM } from '200ish'
import { agentTask } from '../dist/core/agent.js'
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
    'review_trace',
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
  const trace = await client.readResource({ uri: 'ish://runs/' + b.runId + '/trace.json' })
  const recorded = traceSchema.parse(JSON.parse(trace.contents[0].text))
  const inspection = await ok('inspect_run', { runId: b.runId })
  assert.deepEqual(recorded, inspection.record)
  assert.deepEqual(parseTraceDocument(JSON.stringify(inspection)), recorded)
  assert.throws(
    () => parseTraceDocument(JSON.stringify({ ...inspection, verdict: 'failed' })),
    /does not match/,
  )
  assert.doesNotMatch(trace.contents[0].text, /127\.0\.0\.1|local-only|api_key/)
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

test('prompts and read-only resources describe the same fixture and expire with the run', async (t) => {
  const { client, ok } = await session(t)
  const prompts = await client.listPrompts()
  assert.deepEqual(
    prompts.prompts.map((p) => p.name),
    ['audit_export'],
  )
  const prompt = (args = {}) => client.getPrompt({ name: 'audit_export', arguments: args })
  assert.equal((await prompt()).messages[0].content.text, agentTask(3))
  assert.equal((await prompt({ page: '7' })).messages[0].content.text, agentTask(7))
  await assert.rejects(prompt({ page: '9' }))
  const uri = 'ish://fixture/solami-accounts-v1'
  const list = async () => (await client.listResources()).resources.map((r) => r.uri)
  assert.deepEqual(await list(), [uri])
  const fixture = JSON.parse((await client.readResource({ uri })).contents[0].text)
  assert.equal(fixture.method, 'getProgramAccountsV2')
  assert.equal(fixture.params[0], PROGRAM)
  assert.equal(fixture.verification.expectedUnique, 10000)
  assert.equal(fixture.faults.code, -32005)
  const templates = await client.listResourceTemplates()
  assert.equal(templates.resourceTemplates[0].uriTemplate, 'ish://runs/{runId}/trace.json')
  const a = await ok('start_run', { page: 2 })
  const traceUri = 'ish://runs/' + a.runId + '/trace.json'
  assert.deepEqual(await list(), [uri, traceUri])
  const read = () => client.readResource({ uri: traceUri })
  const parsed = traceSchema.parse(JSON.parse((await read()).contents[0].text))
  assert.equal(parsed.scenario.page, 2)
  assert.equal(parsed.output, null)
  await assert.rejects(client.readResource({ uri: 'file:///private.csv' }))
  await ok('close_run', { runId: a.runId })
  await assert.rejects(read())
  assert.deepEqual(await list(), [uri])
})

test('saved browser traces can be reviewed without a live run or a claimed verdict', async (t) => {
  const { ok, call } = await session(t)
  const { simulate } = await import('../dist/core/simulate.js')
  const record = (page, policy) => ({
    ...simulate({ page, fault: 'once' }, policy).record,
    source: 'browser',
  })
  const trace = record(3, 'keep')
  const review = await ok('review_trace', { trace })
  assert.equal(review.evidence, 'recorded-counts')
  assert.equal(review.source, 'browser')
  assert.equal(review.result.verdict, 'failed')
  assert.equal(review.result.output.missing, 2000)
  const comparison = await ok('review_trace', { trace, after: record(3, 'discard') })
  assert.equal(comparison.comparison.after.verdict, 'passed')
  assert.equal(comparison.comparison.sameRequests, true)
  assert.equal((await call('review_trace', { trace, after: record(2, 'discard') })).isError, true)
  for (const invalid of [
    { ...trace, verdict: 'passed' },
    { ...trace, rpcUrl: 'http://localhost' },
    { ...trace, steps: [trace.steps[2]] },
  ]) {
    assert.equal((await call('review_trace', { trace: invalid })).isError, true)
  }
})
