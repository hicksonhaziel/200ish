import { useState } from 'react'
import { ArrowRight, Check, Columns2, RotateCcw } from 'lucide-react'
import { PAGE_SIZE } from '../core/fixture'
import type { Disposition } from '../core/replay'
import { type View, type Policy, format, pad, createView } from './model'
import { moveInGroup } from './navigation'
import { Modal, Snippet } from './components'
import { install } from './package'
import { TestDownload } from './LocalSetup'
import { simulate } from '../core/simulate'

type Props = { view: View; policy: Policy; toggle: () => void; compare: () => void }

export function Recovery({ view, policy, toggle, compare }: Props) {
  const clean = policy === 'discard'
  const { scenario, output } = view.record
  const partial = format((scenario.page - 1) * PAGE_SIZE)
  return (
    <div className={'recovery' + (clean ? ' clean' : '')}>
      <p>
        {clean ? <Check aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
        <span>
          <b>Page {scenario.page} hit a rate limit.</b>{' '}
          {clean
            ? 'Clearing ' + partial + ' partial rows on restart saved every account once.'
            : 'Keeping ' +
              partial +
              ' rows on restart left ' +
              format(output!.missing) +
              ' accounts out of the CSV.'}
        </span>
      </p>
      <div>
        <button className="quiet" onClick={compare}>
          <Columns2 />
          Compare exports
        </button>
        <button className={'btn ' + (clean ? 'secondary' : 'primary')} onClick={toggle}>
          {clean ? 'Keep partial rows' : 'Discard partial rows'} <ArrowRight />
        </button>
      </div>
    </div>
  )
}

const states: Record<Disposition, string> = {
  written: 'Written',
  repeated: 'Repeated',
  trimmed: 'Cut off',
  discarded: 'Cleared',
  limited: 'Rate limited',
}
function placement(view: View, index: number) {
  const step = view.frames[index]!
  const position = view.blocks.findIndex((b) => b.request === step.request)
  if (position < 0)
    return step.disposition === 'trimmed'
      ? view.blocks.some((b) => b.page === view.record.steps[index]!.page)
        ? 'Cut off · First copy kept'
        : 'Cut off · Missing from file'
      : 'Cleared before the restart'
  return (
    'Rows ' +
    format(position * PAGE_SIZE + 1) +
    '–' +
    format((position + 1) * PAGE_SIZE) +
    (step.disposition === 'repeated' ? ' · Already in file' : '')
  )
}

export function ExportComparison({
  view,
  policy,
  toggle,
  close,
  inspect,
}: Omit<Props, 'compare'> & { close: () => void; inspect: (index: number) => void }) {
  const { page } = view.record.scenario
  const clean = policy === 'discard'
  const [alternate] = useState(() => createView({ page, policy: clean ? 'keep' : 'discard' }))
  const [cursor] = useState(() => simulate(view.record.scenario, 'retry-page').record)
  const saved = view.record.steps.length - cursor.steps.length
  const [before, after] = clean ? [alternate, view] : [view, alternate]
  const initial = before.frames.findIndex(
    (f, i) =>
      f.disposition === 'trimmed' &&
      !before.blocks.some((b) => b.page === before.record.steps[i]!.page),
  )
  const [index, select] = useState(initial)
  const current = view.record.steps[index]!
  const count = view.frames.length - 1
  return (
    <Modal title="Which pages made it into the CSV?" onClose={close} wide>
      <p>
        Both exporters received {format(count * PAGE_SIZE)} rows in {count + 1} requests. The CSV
        holds 10,000 rows. Select a page to follow it through both versions.
      </p>
      <div className="receipt">
        {[1, 2].map((attempt) => {
          const rows = view.frames.filter(
            (f) => f.attempt === attempt && f.disposition !== 'limited',
          )
          return (
            <div key={attempt}>
              <div className="receipt-title">
                <b>{attempt === 1 ? 'First attempt' : 'Restart from page 1'}</b>
                <span>{format(rows.length * PAGE_SIZE)} rows</span>
              </div>
              <div
                className="receipt-pages"
                role="toolbar"
                aria-label={'Attempt ' + attempt}
                onKeyDown={(e) => moveInGroup(e)}
              >
                <div>
                  <span>Keep</span>
                  <span>Clear</span>
                </div>
                {rows.map((f) => {
                  const i = f.request - 1
                  const page = pad(view.record.steps[i]!.page)
                  const a = before.frames[i]!.disposition
                  const b = after.frames[i]!.disposition
                  const label =
                    'Request ' +
                    pad(i + 1) +
                    ', page ' +
                    page +
                    '. Keep partial rows, ' +
                    states[a] +
                    '. Clear partial rows, ' +
                    states[b]
                  return (
                    <button
                      key={i}
                      tabIndex={
                        i ===
                        (view.frames[index]!.attempt === attempt ? index : rows[0]!.request - 1)
                          ? 0
                          : -1
                      }
                      aria-pressed={i === index}
                      title={label}
                      onClick={() => select(i)}
                    >
                      <b className="sr-only">Request {pad(i + 1)}, keep partial rows, page </b>
                      <span className={a}>{page}</span>
                      <b className="sr-only">{states[a]}. Clear partial rows, page </b>
                      <span className={b}>{page}</span>
                      <b className="sr-only">{states[b]}</b>
                    </button>
                  )
                })}
              </div>
            </div>
          )
        })}
        <div className="receipt-key">
          {(['written', 'repeated', 'discarded', 'trimmed'] as const).map((kind) => (
            <span key={kind}>
              <i className={kind} />
              {states[kind]}
            </span>
          ))}
        </div>
      </div>
      <div className="receipt-outcome" role="status">
        <h3>
          Request {pad(index + 1)} · Page {pad(current.page)}
        </h3>
        <div>
          <b>Keep partial rows</b>
          <span>{placement(before, index)}</span>
        </div>
        <div>
          <b>Clear partial rows</b>
          <span>{placement(after, index)}</span>
        </div>
      </div>
      <div className="receipt-actions">
        <button className="quiet" onClick={() => inspect(index)}>
          Inspect request {pad(index + 1)} <ArrowRight />
        </button>
        <button className="btn primary" onClick={toggle}>
          {clean ? 'Restore broken export' : 'Apply clean restart'}
          <ArrowRight />
        </button>
      </div>
      <details className="cursor-option">
        <summary>
          Retry just page {page} · Save {saved} {saved === 1 ? 'request' : 'requests'}
        </summary>
        <div className="setup-step">
          <p>
            With direct JSON-RPC, keep the cursor until the page succeeds. In this simulation the
            client retries it once, without fetching the earlier pages again.
          </p>
          <div className="cursor-steps" aria-label="Pages in request order">
            {cursor.steps.map((step, i) => (
              <span key={i} className={step.code ? 'limited' : step.visit > 1 ? 'retried' : ''}>
                {pad(step.page)}
                {step.code ? (
                  <b className="sr-only"> rate limited</b>
                ) : step.visit > 1 ? (
                  <b className="sr-only"> retried</b>
                ) : null}
              </span>
            ))}
          </div>
          <p>
            <b>
              {cursor.steps.length} requests · {format(cursor.output!.unique)} unique IDs
            </b>
          </p>
          <p>
            Try this strategy in a Node.js 22.13+ project. Install the helper and save the test in
            your project root.
          </p>
          <Snippet label="Copy npm install" text={install} />
          <TestDownload page={page} />
        </div>
      </details>
    </Modal>
  )
}
