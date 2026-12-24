#!/usr/bin/env node
import { readFile, stat, writeFile } from 'node:fs/promises'
import { analyzeCsv, CSV_LIMIT, parseAccountCsv } from './core/csv.js'
import { parseArgs } from 'node:util'
import { assess, compare, parseTraceDocument, type Trace } from './core/report.js'
import { scenarioSchema, type Scenario } from './core/fixture.js'
import { attachCase } from './node/client.js'
import { captureExample, requireExampleSdk } from './node/example.js'
import { openCase } from './node/server.js'
import { summary } from './node/print.js'
import type { ExportPolicy } from './node/exporter.js'

const HELP = `200ish  /  Test an account export under a Solami rate limit.

  200ish lab       Open a local browser workspace for the SDK or your test
  200ish demo      Compare the broken and fixed SDK examples
  200ish serve     Start a single local run for your own exporter
  200ish check <export.csv>    Check IDs offline without a running fixture
  200ish verify <export.csv>   Submit a CSV column to ISH_RPC_URL
  200ish inspect <trace.json>  Read a saved trace locally
  200ish compare <before.json> <after.json>   Compare saved traces
  200ish setup codex    Install, verify and register a local server for Codex
  200ish mcp       Launch the local MCP server over stdio

  --column <name>          CSV column for check or verify (default pubkey)
  --page 2|3|7             Inject the fault on this page (default 3)
  --fault once|always|none Rate limit policy (default once)
  --case restart-cap|discard|append|stop   Run just one demo policy
  --trace <file>           Save a new trace from serve or a single demo
  --csv <file>             Save a new CSV from a single demo
  --assert                 Require passing results (compare checks after only)
  --json                   Print structured results

Examples
  200ish demo --case restart-cap --trace broken.trace.json
  200ish demo --case discard --assert
  200ish serve --page 7`

const policies = new Map<string, ExportPolicy>([
  ['restart-cap', 'keep'],
  ['discard', 'discard'],
  ['append', 'append'],
  ['stop', 'stop'],
])

async function save(path: string, content: string) {
  await writeFile(path, content, { flag: 'wx', mode: 0o600 })
}

async function smallFile(path: string, max: number) {
  const info = await stat(path)
  if (!info.isFile() || info.size > max)
    throw new Error('Expected a regular file up to ' + max + ' bytes')
  return readFile(path, 'utf8')
}

async function readTraceFile(path: string) {
  const raw = await smallFile(path, 65536)
  try {
    return parseTraceDocument(raw)
  } catch {
    throw new Error('Invalid 200ish trace')
  }
}

async function demo(config: Scenario, policy: ExportPolicy, csv?: string) {
  const example = await captureExample(config, policy)
  if (csv && example.csv !== null) await save(csv, example.csv)
  else if (csv) console.error('No complete export to write')
  return example.record
}

async function serve(config: Scenario, json: boolean) {
  let done!: (record: Trace) => void
  const result = new Promise<Trace>((resolve) => {
    done = resolve
  })
  const run = await openCase(config, {
    onUpdate(record) {
      if (record.output) done(record)
      else if (!json) {
        const step = record.steps.at(-1)!
        console.log(
          '  Page ' +
            step.page +
            '   HTTP 200   ' +
            (step.code ? 'RPC ' + step.code + ' · Rate limited' : '1,000 accounts'),
        )
      }
    },
    onExpire() {
      done(run.inspect())
    },
  })
  const stop = () => done(run.inspect())
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  try {
    if (json) console.log(JSON.stringify({ event: 'ready', rpcUrl: run.rpcUrl, scenario: config }))
    else
      console.log(
        '200ish   /   Waiting for your local exporter\n\nISH_RPC_URL=' +
          run.rpcUrl +
          '\n\nUse the local-only token. Submit the output or press Ctrl+C to finish.\n',
      )
    return await result
  } finally {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    await run.close()
  }
}

async function verify(path: string, column?: string) {
  const url = process.env.ISH_RPC_URL
  if (!url) throw new Error('Set ISH_RPC_URL to the URL from serve or start_run')
  const run = attachCase(url)
  const ids = parseAccountCsv(await smallFile(path, CSV_LIMIT), column)
  return run.submitOutput(ids)
}

async function lab(json: boolean) {
  requireExampleSdk()
  const { openLab } = await import('./node/lab.js')
  const session = await openLab()
  if (json) console.log(JSON.stringify({ event: 'ready', url: session.url }))
  else
    console.log(
      '200ish  /  Local lab\n\nOpen ' +
        session.url +
        '/ in your browser.\nPress Ctrl+C to close the lab and any active fixture.\n',
    )
  await new Promise<void>((resolve) => {
    const stop = () => {
      process.off('SIGINT', stop)
      process.off('SIGTERM', stop)
      resolve()
    }
    process.once('SIGINT', stop)
    process.once('SIGTERM', stop)
  })
  await session.close()
}

async function main() {
  const [command, ...args] = process.argv.slice(2)
  if (!command || ['--help', '-h', 'help'].includes(command)) {
    console.log(HELP)
    return
  }
  if (command === 'lab') {
    const { values } = parseArgs({
      args,
      options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
    })
    if (values.help) return console.log(HELP)
    return lab(!!values.json)
  }
  if (command === 'setup' && args.length === 1 && args[0] === 'codex') {
    const { setupCodex } = await import('./node/setup.js')
    return setupCodex()
  }
  if (command === 'mcp' && args.length === 0) {
    const { startMcp } = await import('./mcp/server.js')
    return startMcp()
  }
  if (!['demo', 'serve', 'inspect', 'compare', 'verify', 'check'].includes(command))
    throw new Error('Unknown command. Run 200ish --help.')
  const { positionals, values: flags } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      assert: { type: 'boolean' },
      trace: { type: 'string' },
      csv: { type: 'string' },
      page: { type: 'string' },
      column: { type: 'string' },
      fault: { type: 'string' },
      case: { type: 'string' },
    },
  })
  if (flags.help) {
    console.log(HELP)
    return
  }
  const csvInput = command === 'check' || command === 'verify'
  const hasPath = csvInput || command === 'inspect' || command === 'compare'
  if (command === 'compare') {
    if (positionals.length !== 2) throw new Error('Specify the before and after trace files')
  } else if (positionals.length !== (hasPath ? 1 : 0))
    throw new Error(hasPath ? 'Specify one input file' : 'Unexpected positional argument')
  if (
    (!csvInput && flags.column !== undefined) ||
    (hasPath &&
      (flags.page !== undefined || flags.fault !== undefined || flags.trace !== undefined)) ||
    (command !== 'demo' && (flags.case !== undefined || flags.csv !== undefined))
  )
    throw new Error('Unsupported option for ' + command)
  if ([flags.trace, flags.csv, flags.case].includes('')) throw new Error('Empty option value')
  const parsed = scenarioSchema.safeParse({
    page: Number(flags.page ?? 3),
    fault: flags.fault ?? 'once',
  })
  if (!parsed.success) throw new Error('Use --page 2, 3 or 7 and --fault once, always or none')
  const config = parsed.data
  const json = !!flags.json
  if (command === 'check') {
    const { report } = analyzeCsv(await smallFile(positionals[0]!, CSV_LIMIT), flags.column)
    const o = report.output
    if (json) console.log(JSON.stringify(report))
    else
      console.log(
        [
          '200ish   /   CSV only · No request history',
          (report.complete ? 'COMPLETE' : 'INCOMPLETE') +
            '   ' +
            o.rows +
            ' rows   ' +
            o.unique +
            ' unique   ' +
            o.missing +
            ' missing   ' +
            o.repeated +
            ' repeated   ' +
            o.unexpected +
            ' unexpected',
          ...report.pages
            .filter((p) => p.missing || p.repeated)
            .map(
              (p) =>
                'Page ' + p.page + '   ' + p.missing + ' missing   ' + p.repeated + ' repeated',
            ),
          ...(o.firstRepeat
            ? ['Row ' + o.firstRepeat.repeat + ' repeats row ' + o.firstRepeat.original]
            : []),
          ...(o.firstUnexpected ? ['First unexpected ID at row ' + o.firstUnexpected] : []),
        ].join('\n'),
      )
    if (!report.complete) process.exitCode = 1
    return
  }
  if (command === 'compare') {
    const before = await readTraceFile(positionals[0]!)
    const after = await readTraceFile(positionals[1]!)
    const diff = compare(before, after)
    const sources = { before: before.source ?? 'local', after: after.source ?? 'local' }
    if (json) console.log(JSON.stringify({ ...diff, sources }))
    else
      console.log(
        [
          '200ish   /   Recorded traces · ' +
            diff.scenario.fault +
            ' on page ' +
            diff.scenario.page,
          'Before · ' + sources.before + '\n' + summary(before),
          'After · ' + sources.after + '\n' + summary(after),
          diff.sameRequests ? 'Same request history.' : 'Request histories differ.',
        ].join('\n\n'),
      )
    if (flags.assert && diff.after.verdict !== 'passed') process.exitCode = 1
    return
  }
  let record: Trace
  if (command === 'serve') record = await serve(config, json)
  else if (command === 'verify') record = await verify(positionals[0]!, flags.column)
  else if (command === 'inspect') record = await readTraceFile(positionals[0]!)
  else {
    if (!flags.case) {
      if (flags.csv || flags.trace)
        throw new Error('Select a single --case to save its CSV or trace')
      const before = await demo(config, 'keep')
      const after = await demo(config, 'discard')
      const diff = compare(before, after)
      if (json) console.log(JSON.stringify(diff))
      else
        console.log(
          '200ish   /   Solami SDK · synthetic accounts · ' +
            config.fault +
            ' on page ' +
            config.page +
            '\n\nKeep partial rows\n' +
            summary(before) +
            '\n\nDiscard partial rows\n' +
            summary(after) +
            (diff.sameRequests ? '\n\nSame request history.' : ''),
        )
      if (flags.assert && (diff.before.verdict !== 'passed' || diff.after.verdict !== 'passed'))
        process.exitCode = 1
      return
    }
    const policy = policies.get(flags.case)
    if (!policy) throw new Error('Unknown demo case. Try restart-cap, discard, append or stop.')
    record = await demo(config, policy, flags.csv)
  }
  if (flags.trace) await save(flags.trace, JSON.stringify(record, null, 2) + '\n')
  const status = assess(record)
  console.log(
    json
      ? JSON.stringify({ record, ...status })
      : (record.source === 'browser' ? 'Saved browser simulation\n' : '') + summary(record),
  )
  if ((flags.assert || command === 'serve' || command === 'verify') && status.verdict !== 'passed')
    process.exitCode = 1
}
main().catch((error) => {
  console.error('200ish: ' + (error instanceof Error ? error.message : 'Command failed'))
  process.exitCode = 2
})
