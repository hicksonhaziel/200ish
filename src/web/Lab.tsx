import { useState } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  CircleAlert,
  Columns2,
  Copy,
  Download,
  FileCheck2,
  FileDown,
  RefreshCw,
  Terminal,
  X,
} from 'lucide-react'
import { METHOD, PAGE_COUNT } from '../core/fixture'
import { assess } from '../core/report'
import type { LabResult } from '../core/lab'
import { CopyButton, Modal } from './components'
import { Counts } from './ExportFile'
import { Comparison } from './Comparison'
import { Requests } from './Requests'
import { exampleFile, useLab } from './labClient'
import { version, sdkVersion } from './package'
import { Setup, strategies, type Plan } from './LabSetup'
import { download, format, GUIDE, pad, scenarioLabel } from './model'

type Client = ReturnType<typeof useLab>
type Inspect = (csv: string) => void

function Preview({ scenario, strategy }: Plan) {
  const fault = scenario.fault !== 'none'
  return (
    <section className="surface lab-preview">
      <div className="section-head flex items-center justify-between">
        <h2>Planned scan</h2>
        <span className="count">10 pages × 1,000 accounts</span>
      </div>
      <div className="preview-body">
        <div className="preview-pages" aria-hidden="true">
          {Array.from({ length: PAGE_COUNT }, (_, i) => i + 1).map((page) => (
            <div key={page} className={fault && page === scenario.page ? 'at-risk' : ''}>
              <i>{fault && page === scenario.page && <X />}</i>
              <span>{pad(page)}</span>
            </div>
          ))}
        </div>
        <h3>
          {fault
            ? 'Page ' + scenario.page + ' returns a rate limit.'
            : 'Ten pages without a rate limit.'}
        </h3>
        <p>
          {fault
            ? 'The server sends HTTP 200 with RPC error −32005 ' +
              (scenario.fault === 'always' ? 'on every visit' : 'on the first visit') +
              '. '
            : ''}
          {strategy === 'project'
            ? 'Check the IDs in your exporter’s file.'
            : 'Run the SDK example to check the CSV.'}
        </p>
      </div>
      <div className="preview-foot">
        <strong>Pass criteria</strong>
        <span>10,000 expected IDs, each once</span>
        <span>Last page received</span>
        {fault && <span>Rate limit reached</span>}
      </div>
    </section>
  )
}

function Project({ url }: { url: string }) {
  const env = 'ISH_RPC_URL=' + url
  const [cursor, setCursor] = useState(false)
  const dir = decodeURIComponent(
    document.querySelector<HTMLMetaElement>('meta[name="200ish-examples"]')!.content,
  )
  const file = (cursor ? 'rpc' : 'export') + '/export.test.mjs'
  // Quote the absolute path for a POSIX shell, including embedded single quotes.
  const command = "node --test '" + (dir + file).replaceAll("'", "'\\''") + "'"
  return (
    <section className="surface connect-project">
      <div className="section-head flex items-center justify-between">
        <h2 className="flex items-center gap-2">
          <Terminal />
          Connect your test
        </h2>
        <span className="badge good">Listening</span>
      </div>
      <div className="connect-body">
        <p>
          Run the bundled example in a second terminal, or copy <code>ISH_RPC_URL</code> to prefix
          your own test.
        </p>
        <div className="segment project-tests" role="group" aria-label="Example test">
          <button aria-pressed={!cursor} onClick={() => setCursor(false)}>
            SDK restart
          </button>
          <button aria-pressed={cursor} onClick={() => setCursor(true)}>
            HTTP cursor retry
          </button>
        </div>
        <div className="command-preview">
          <code>ISH_RPC_URL=•••• node --test …/{file}</code>
        </div>
        <div className="flex flex-wrap gap-3">
          <CopyButton
            label="Copy test command"
            className="btn primary"
            key={command}
            text={env + ' ' + command}
          >
            <Copy />
            Copy test command
          </CopyButton>
          <CopyButton label="Copy ISH_RPC_URL" className="btn secondary" text={env}>
            <Copy />
            Copy ISH_RPC_URL
          </CopyButton>
        </div>
        <p className="fine">
          Keep the copied URL private. Use <code>local-only</code> as the token. The fixture expires
          after 10 idle minutes.
        </p>
      </div>
    </section>
  )
}

function statusText(result: LabResult) {
  const { record, state } = result
  const { output: out } = record
  const check = assess(record)
  if (state === 'expired') return 'Fixture expired after inactivity. Start a fresh run.'
  if (state === 'error') return 'The SDK could not finish. Check the terminal and try a fresh run.'
  if (state === 'stopped') return 'Run stopped before the export was submitted.'
  if (state === 'active') {
    if (check.terminalSeen) return 'Last page received. Waiting for the IDs from the finished file.'
    if (result.strategy === 'project' && !record.steps.length)
      return 'Waiting for the first request from your test.'
    return 'Reading synthetic accounts from the local fixture…'
  }
  if (!out) return 'The scan ended without a finished file. No IDs were submitted.'
  if (check.verdict === 'passed')
    return (
      'All 10,000 expected accounts appear exactly once.' +
      (out.inOrder ? '' : ' The file order changed.')
    )
  if (out.firstRepeat)
    return (
      'Row ' +
      format(out.firstRepeat.repeat) +
      ' repeats row ' +
      format(out.firstRepeat.original) +
      '.' +
      (out.firstMissing
        ? ' First missing ID at fixture row ' + format(out.firstMissing) + '.'
        : '') +
      (out.unexpected ? ' ' + format(out.unexpected) + ' unexpected IDs.' : '')
    )
  return check.reasons.join(' · ')
}

function Result({
  current,
  previous,
  inspect,
  rerun,
  disabled,
}: {
  current: LabResult
  previous: LabResult | null
  inspect: Inspect
  rerun: (next: Plan) => void
  disabled: boolean
}) {
  const { record, strategy, state } = current
  const { output, steps, scenario } = record
  const [compare, setCompare] = useState(false)
  const [issue, setIssue] = useState('')
  const [reading, setReading] = useState(false)
  const active = state === 'active'
  const { verdict, terminalSeen, faultReached } = assess(record)
  const compatible =
    previous &&
    previous.record.scenario.page === scenario.page &&
    previous.record.scenario.fault === scenario.fault
  const canFix =
    state === 'complete' &&
    verdict !== 'passed' &&
    scenario.fault === 'once' &&
    strategy !== 'project' &&
    strategy !== 'discard'
  async function file(open: boolean) {
    setReading(true)
    setIssue('')
    try {
      const csv = await exampleFile(current.id)
      if (open) inspect(csv)
      else download('200ish-' + strategy + '.csv', csv, 'text/csv')
    } catch {
      setIssue('The SDK file is no longer available. Run the example again.')
    } finally {
      setReading(false)
    }
  }
  const name = strategies[strategy]
  return (
    <>
      <section className="surface result-card">
        <div className="section-head flex items-center justify-between">
          <h2>{name}</h2>
          <span
            className={
              'badge ' +
              (active || verdict === 'unverified'
                ? 'running'
                : verdict === 'passed'
                  ? 'good'
                  : 'bad')
            }
          >
            {active ? (
              <>
                <i className="dot" /> Running
              </>
            ) : verdict === 'passed' ? (
              <>
                <Check />
                Passed
              </>
            ) : verdict === 'failed' ? (
              <>
                <CircleAlert />
                Failed
              </>
            ) : (
              'Unverified'
            )}
          </span>
        </div>
        {output && <Counts {...output} />}
        <div className="result-body">
          <p role="status">{statusText(current)}</p>
          {!active && (
            <div className="flex items-center flex-wrap gap-3">
              {canFix && (
                <button
                  className="btn primary"
                  disabled={disabled}
                  onClick={() => rerun({ strategy: 'discard', scenario })}
                >
                  Try a clean restart <ArrowRight />
                </button>
              )}
              {compatible && (
                <button
                  className={'btn ' + (canFix ? 'secondary' : 'primary')}
                  onClick={() => setCompare(true)}
                >
                  <Columns2 />
                  Compare runs
                </button>
              )}
              {output && strategy !== 'project' && (
                <>
                  <button
                    className="quiet"
                    onClick={() => void file(true)}
                    disabled={reading || disabled}
                  >
                    <FileCheck2 />
                    Inspect CSV
                  </button>
                  <button
                    className="quiet"
                    onClick={() => void file(false)}
                    disabled={reading || disabled}
                  >
                    <Download />
                    Download CSV
                  </button>
                </>
              )}
              <button
                className="quiet"
                onClick={() =>
                  download(
                    '200ish-' + strategy + '-page-' + scenario.page + '.trace.json',
                    JSON.stringify(record, null, 2) + '\n',
                    'application/json',
                  )
                }
              >
                <FileDown />
                Save trace
              </button>
            </div>
          )}
          {issue && (
            <p role="alert" className="failure">
              {issue}
            </p>
          )}
          {!active && previous && !compatible && (
            <p className="fine">
              To compare with the previous run, choose the same fault and page.
            </p>
          )}
        </div>
      </section>
      <section className="surface lab-requests">
        <div className="section-head flex items-center justify-between">
          <h2 className="flex items-center gap-2">Request history</h2>
          <span className="count">
            {steps.length} {steps.length === 1 ? 'request' : 'requests'}
          </span>
        </div>
        <div className="result-body">
          <p className="fine">
            {scenarioLabel(scenario)} · {terminalSeen ? 'Last page received' : 'Scan unfinished'}
            {scenario.fault !== 'none' && !faultReached ? ' · Fault not reached' : ''}
          </p>
          <Requests steps={steps} />
        </div>
      </section>
      {compare && previous && (
        <Modal title="Compare runs" wide onClose={() => setCompare(false)}>
          <Comparison
            first={previous.record}
            second={record}
            labels={[strategies[previous.strategy], name]}
          />
        </Modal>
      )}
    </>
  )
}

function Workspace({ client, inspect }: { client: Client; inspect: Inspect }) {
  const { data, send, busy, error } = client
  const { current, previous, rpcUrl } = data!
  const [plan, setPlan] = useState<Plan>(() => ({
    strategy: current?.strategy ?? 'keep',
    scenario: current?.record.scenario ?? { page: 3, fault: 'once' },
  }))
  const active = current?.state === 'active'
  function run(next: Plan) {
    setPlan(next)
    void send({ action: 'begin', ...next })
    if (matchMedia('(max-width: 850px)').matches)
      requestAnimationFrame(() =>
        document.getElementById('lab-results')?.scrollIntoView({ block: 'start' }),
      )
  }
  return (
    <div className="lab-grid">
      <Setup
        plan={active ? { strategy: current.strategy, scenario: current.record.scenario } : plan}
        change={setPlan}
        run={() => run(plan)}
        stop={() => current && void send({ action: 'stop', id: current.id })}
        active={active}
        busy={busy}
        disabled={!!error}
      />
      <div className="lab-results" id="lab-results">
        {rpcUrl && !error && <Project url={rpcUrl} />}
        {current ? (
          <Result
            key={current.id}
            current={current}
            previous={previous}
            inspect={inspect}
            rerun={run}
            disabled={busy || !!error}
          />
        ) : (
          <Preview {...plan} />
        )}
      </div>
    </div>
  )
}

export function Lab({ inspect }: { inspect: Inspect }) {
  const client = useLab()
  return (
    <main className="wrap content lab">
      <div className="intro flex items-center justify-between gap-4">
        <div>
          <h1>Local lab</h1>
          <p>
            Solami SDK {sdkVersion} <span className="slash">/</span> <code>{METHOD}</code>
          </p>
        </div>
        {client.data && !client.error && (
          <span className="local-status">
            <span className="dot" /> Connected
          </span>
        )}
      </div>
      {client.error && (
        <div className="lab-error" role="alert">
          {client.error}
          <button className="btn secondary" onClick={() => void client.send({ action: 'status' })}>
            <RefreshCw />
            Reconnect
          </button>
        </div>
      )}
      {client.data ? (
        <Workspace client={client} inspect={inspect} />
      ) : (
        !client.error && <p role="status">Connecting to the local server…</p>
      )}
      <footer className="flex justify-between flex-wrap gap-3">
        <span>200ish v{version} · Last two runs kept in memory</span>
        <a className="quiet" href={GUIDE + 'local.md'} target="_blank" rel="noreferrer">
          Test your exporter <ArrowUpRight />
        </a>
      </footer>
    </main>
  )
}
