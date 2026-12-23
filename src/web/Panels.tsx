import { useRef, useState, type DragEvent } from 'react'
import { ArrowUpRight, Columns2, FileJson, Upload, ArrowRight, Terminal } from 'lucide-react'
import { Requests } from './Requests'
import { Comparison } from './Comparison'
import { assess, compare, type Trace } from '../core/report'
import { METHOD } from '../core/fixture'
import { CopyButton, Modal, Snippet, type Panel } from './components'
import { Counts } from './ExportFile'
import { agentTask, format, GUIDE, readTrace, REPO, scenarioLabel, type Settings } from './model'

function TraceImport({ onLoad, before }: { onLoad: (trace: Trace) => void; before?: Trace }) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const [paste, setPaste] = useState(false)
  const [json, setJson] = useState('')
  const pending = useRef(0)
  function switchMode(on: boolean) {
    pending.current++
    setPaste(on)
    setDrag(false)
    setError('')
    setJson('')
  }
  async function load(file: File | string | undefined) {
    if (!file) return
    const revision = ++pending.current
    try {
      const next = await readTrace(file)
      if (revision !== pending.current) return
      if (before) {
        try {
          compare(before, next)
        } catch {
          throw new Error('Choose a trace with the same fault policy and page as the first run.')
        }
      }
      onLoad(next)
    } catch (e) {
      if (revision === pending.current) setError((e as Error).message)
    }
  }
  function drop(e: DragEvent) {
    e.preventDefault()
    setDrag(false)
    void load(e.dataTransfer.files[0])
  }
  return (
    <>
      <p>
        {before
          ? 'Choose the second run for page ' +
            before.scenario.page +
            ' with fault policy “' +
            before.scenario.fault +
            '”.'
          : 'Open a trace from the playground, CLI or MCP.'}{' '}
        Data stays in this browser.
      </p>
      <div className="segment" role="group" aria-label="Trace input">
        <button
          aria-pressed={!paste}
          onClick={() => {
            if (paste) switchMode(false)
          }}
        >
          Choose file
        </button>
        <button
          aria-pressed={paste}
          onClick={() => {
            if (!paste) switchMode(true)
          }}
        >
          Paste JSON
        </button>
      </div>
      {paste ? (
        <form
          className="paste-trace"
          onSubmit={(e) => {
            e.preventDefault()
            void load(json)
          }}
        >
          <label htmlFor="trace-json">Trace or inspect_run result · Up to 64 KiB</label>
          <textarea
            id="trace-json"
            autoFocus
            value={json}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            placeholder={'{ "fixture": "solami-accounts-v1", … }'}
            onChange={(e) => {
              pending.current++
              setJson(e.target.value)
              setError('')
            }}
          />
          <p className="fine">
            Use a saved trace or a single CLI result from --json. Keep private run URLs and
            credentials out of this field.
          </p>
          <button className="btn primary" disabled={!json.trim()}>
            {before ? 'Compare this trace' : 'Open trace'}
            <ArrowRight />
          </button>
        </form>
      ) : (
        <>
          <input
            hidden
            ref={input}
            type="file"
            accept=".json,application/json"
            aria-label="Trace file"
            onChange={(e) => {
              void load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            className={'drop-area' + (drag ? ' dragging' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={drop}
            onClick={() => input.current?.click()}
          >
            <Upload />
            <b>Choose a file or drop it here</b>
            <span>200ish trace · JSON · up to 64 KiB</span>
          </button>
        </>
      )}
      {error && (
        <p className="failure" role="alert">
          {error}
        </p>
      )}
      {!before && !paste && (
        <>
          <h3>Generate an example</h3>
          <Snippet text="node dist/cli.js demo --case restart-cap --trace broken.trace.json" />
          <p className="fine">
            From the built checkout. Traces contain page history, counts and data row numbers. The
            exported public keys stay out of the trace.
          </p>
        </>
      )}
    </>
  )
}

export function Recorded({ record, onBack }: { record: Trace; onBack: () => void }) {
  const { verdict, reasons, terminalSeen, faultReached } = assess(record)
  const [comparison, setComparison] = useState<Trace | 'open' | null>(null)
  const out = record.output
  return (
    <main className="wrap content recorded">
      <div className="intro flex items-center justify-between gap-4">
        <div>
          <h1>Recorded trace</h1>
          <p>
            {record.source === 'browser' ? 'Saved browser simulation' : 'Local trace'} ·{' '}
            {record.fixture} · {METHOD}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button className="btn primary" onClick={() => setComparison('open')}>
            <Columns2 />
            Compare traces
          </button>
          <button className="btn secondary" onClick={onBack}>
            Back to playground
          </button>
        </div>
      </div>
      {comparison && (
        <Modal
          title="Compare traces"
          onClose={() => setComparison(null)}
          wide={comparison !== 'open'}
        >
          {comparison === 'open' ? (
            <TraceImport before={record} onLoad={setComparison} />
          ) : (
            <Comparison first={record} second={comparison} />
          )}
        </Modal>
      )}
      <section className="surface">
        <div className="section-head flex items-center justify-between">
          <h2 className="flex items-center gap-2">
            <FileJson /> Export check
          </h2>
          <span
            className={
              'badge ' + (verdict === 'passed' ? 'good' : verdict === 'failed' ? 'bad' : 'running')
            }
          >
            {verdict}
          </span>
        </div>
        {out && <Counts {...out} />}
        <div className="trace-content">
          <h3>
            {verdict === 'passed'
              ? 'All expected accounts found once.'
              : reasons
                  .map((reason) => reason.replace(/^\d+/, (n) => format(Number(n))))
                  .join(' · ')}
          </h3>
          {out?.firstRepeat && (
            <p>
              Row {format(out.firstRepeat.repeat)} repeated row {format(out.firstRepeat.original)}.
            </p>
          )}
          {out?.firstMissing && (
            <p>First missing ID at fixture position {format(out.firstMissing)}.</p>
          )}
          {out?.firstUnexpected && (
            <p>First unknown ID at output row {format(out.firstUnexpected)}.</p>
          )}
          {out && verdict === 'passed' && !out.inOrder && (
            <p>The file contains the complete set in a different order.</p>
          )}
          <p className="fine">
            This view checks the trace structure and reads the recorded counts. The file contains no
            public keys to independently verify.
          </p>
        </div>
      </section>
      <section className="surface">
        <div className="section-head flex items-center justify-between">
          <h2>Recorded requests</h2>
          <span>{record.steps.length} requests</span>
        </div>
        <div className="trace-content">
          <p>
            {scenarioLabel(record.scenario)} ·{' '}
            {faultReached ? 'Rate limit reached' : 'No rate limit observed'} ·{' '}
            {terminalSeen ? 'Terminal page received' : 'Scan unfinished'}
          </p>
          <Requests steps={record.steps} />
        </div>
      </section>
    </main>
  )
}

type Props = {
  panel: Panel
  onClose: () => void
  settings: Settings
  onLoad: (trace: Trace) => void
  showRepeat: () => void
}
export function Panels({ panel, onClose, settings, onLoad, showRepeat }: Props) {
  if (!panel) return null
  const titles = {
    import: 'Import trace',
    local: 'Run the local CLI',
    mcp: 'Connect a coding agent',
    help: 'What happened to the export?',
  }
  const prior = (settings.page - 1) * 1000
  return (
    <Modal title={titles[panel]} onClose={onClose}>
      {panel === 'import' ? (
        <TraceImport onLoad={onLoad} />
      ) : panel === 'local' ? (
        <>
          <p>
            Run the real Solami SDK against a temporary local server. Use Node.js 22.13 or newer. No
            keys or wallet required.
          </p>
          <h3>01 &nbsp; Open the local lab</h3>
          <Snippet text={'git clone ' + REPO + '.git\ncd 200ish\nnpm ci\nnpm start'} />
          <p>
            Open the printed address. Choose SDK example to compare retries, or My project to watch
            your own exporter. Keep that terminal open.
          </p>
          <h3>02 &nbsp; Or use the CLI for page {settings.page}</h3>
          <Snippet text={'node dist/cli.js demo --page ' + settings.page} />
          <h3>03 &nbsp; Point your exporter at a fresh run</h3>
          <Snippet
            text={'node dist/cli.js serve --page ' + settings.page + ' --trace run.trace.json'}
          />
          <p>
            Set the printed URL in your test, using the dummy token <code>local-only</code>. Submit
            IDs from your finished file. Import the saved trace here to review the result.
          </p>
          <a href={GUIDE + 'local.md'} target="_blank" rel="noreferrer" className="btn secondary">
            Local testing guide <ArrowUpRight />
          </a>
        </>
      ) : panel === 'mcp' ? (
        <>
          <p>
            Give your coding agent a repeatable test. 200ish provides a local endpoint and checks
            the finished export. Your agent runs the project test.
          </p>
          <h3>
            <Terminal /> Connect Codex
          </h3>
          <p>Run once from your built 200ish checkout.</p>
          <Snippet text={'codex mcp add twohundredish -- node "$PWD/dist/cli.js" mcp'} />
          <h3>Try the bundled example</h3>
          <Snippet
            label="Copy example prompt"
            text={
              'Call 200ish run_example for page ' +
              settings.page +
              '. Explain how the two exports differ.'
            }
          />
          <h3>Test your own exporter</h3>
          <p>
            Use the project test helper to submit final public keys. Request history alone leaves
            the export unverified.
          </p>
          <div className="flex items-center flex-wrap gap-3">
            <CopyButton
              label="Copy agent task"
              text={agentTask(settings.page)}
              className="btn primary"
            >
              Copy agent task <ArrowRight />
            </CopyButton>
            <a className="quiet" href={GUIDE + 'mcp.md'} target="_blank" rel="noreferrer">
              Other clients <ArrowUpRight />
            </a>
          </div>
        </>
      ) : (
        <>
          <p>
            This browser example asks for 10,000 synthetic accounts, one page of 1,000 at a time.
            Each account should appear exactly once in the CSV.
          </p>
          <h3>01 &nbsp; Page {settings.page} failed</h3>
          <p>
            The HTTP response said 200 OK. The JSON inside said “Rate limited”. The Solami SDK
            reports an error and stops. Our example exporter starts again at page one.
          </p>
          <h3>02 &nbsp; The first {format(prior)} rows stayed in memory</h3>
          <p>
            Keeping partial rows and trimming the restarted export to 10,000 puts early accounts in
            the file twice. The last pages get cut off.
          </p>
          <h3>03 &nbsp; Start fresh</h3>
          <p>
            Discard the partial rows before restarting. The request history stays the same, but
            every ID now appears once.
          </p>
          <div className="flex flex-wrap gap-3">
            <button className="btn primary" onClick={showRepeat}>
              Find the first repeat
              <ArrowRight />
            </button>
            <a
              className="quiet"
              href="https://solami.dev/docs/troubleshooting#rate-limits"
              target="_blank"
              rel="noreferrer"
            >
              Solami docs
              <ArrowUpRight />
            </a>
          </div>
        </>
      )}
    </Modal>
  )
}
