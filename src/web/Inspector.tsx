import { ArrowLeft, ArrowRight, Braces, Check, Code2, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { cursorFor, METHOD, PAGE_SIZE, PAGE_COUNT, PROGRAM, type Step } from '../core/fixture'
import { format, pad, REPO, type Selection, type View, type Policy } from './model'
import { CopyButton } from './components'

export function RequestInfo({ step, index }: { step: Step; index: number }) {
  const [source, setSource] = useState(false)
  const key = cursorFor(step.page)
  const response = step.code
    ? { jsonrpc: '2.0', id: index + 1, error: { code: step.code, message: 'Rate limited' } }
    : {
        jsonrpc: '2.0',
        id: index + 1,
        result: {
          value: {
            accounts: '[1,000 accounts omitted]',
            paginationKey: step.page === PAGE_COUNT ? null : cursorFor(step.page + 1),
          },
        },
      }
  const request = {
    jsonrpc: '2.0',
    id: index + 1,
    method: METHOD,
    params: [
      PROGRAM,
      { filters: [{ dataSize: 165 }], encoding: 'base64', limit: 1000, paginationKey: key },
    ],
  }
  const data = source ? request : response
  return (
    <div className="request-info">
      <div className="inspector-title flex items-center justify-between">
        <h3>Request {pad(index + 1)}</h3>
        <span className="mono muted">
          Page {step.page} · Visit {step.visit}
        </span>
      </div>
      <div className="status-line">
        <span className="transport">
          <Check />
          HTTP 200 OK
        </span>
        {step.code ? (
          <span className="rpc-error">
            <X />
            RPC {step.code}
          </span>
        ) : (
          <span className="transport">
            <Check />
            1,000 accounts
          </span>
        )}
      </div>
      <div className="json-box">
        <div className="json-head flex items-center">
          <button
            className={!source ? 'picked' : ''}
            aria-pressed={!source}
            onClick={() => setSource(false)}
          >
            Response
          </button>
          <button
            className={source ? 'picked' : ''}
            aria-pressed={source}
            onClick={() => setSource(true)}
          >
            Request
          </button>
          <CopyButton
            className="icon-btn ml-auto"
            text={JSON.stringify(data, null, 2)}
            label={'Copy example ' + (source ? 'request' : 'response')}
          />
        </div>
        <pre className="payload">
          {!source && step.code ? (
            <code>
              {'{\n  "jsonrpc": '}
              <em>"2.0"</em>
              {',\n  "id": '}
              {index + 1}
              {',\n  '}
              <b>"error"</b>
              {': {\n    "code": '}
              <b>{step.code}</b>
              {',\n    "message": '}
              <b>"Rate limited"</b>
              {'\n  }\n}'}
            </code>
          ) : (
            JSON.stringify(data, null, 2)
          )}
        </pre>
      </div>
    </div>
  )
}

function RowInfo({
  view,
  selection,
  select,
}: {
  view: View
  selection: { kind: 'row' | 'missing'; index: number }
  select: (v: Selection) => void
}) {
  const { kind, index } = selection
  const missing = kind === 'missing'
  const key = (missing ? view.expected : view.ids)[index]!
  const match = missing ? undefined : view.pairs.get(index)
  const rows = match === undefined ? [index] : [Math.min(index, match), Math.max(index, match)]
  const page = Math.floor(index / PAGE_SIZE) + 1
  const missingRequest = view.record.steps.findIndex((s) => s.page === page && s.code === null)
  return (
    <div className="row-info">
      <div className="inspector-title">
        <h3>
          {missing ? 'Missing account' : match !== undefined ? 'Matching rows' : 'Exported account'}
        </h3>
      </div>
      <div className="address">
        <div className="flex items-center justify-between">
          <span className="kicker">Public key</span>
          <CopyButton label="Copy full public key" text={key} />
        </div>
        <code>{key}</code>
      </div>
      {missing ? (
        <div className="mapping">
          <button onClick={() => select({ kind: 'request', index: missingRequest })}>
            Fixture row {format(index + 1)}{' '}
            <span>
              Request {pad(missingRequest + 1)} <ArrowRight />
            </span>
          </button>
        </div>
      ) : (
        <div className="mapping">
          {rows.map((row, i) => {
            const request = view.blocks[Math.floor(row / PAGE_SIZE)]!.request
            return (
              <button key={row} onClick={() => select({ kind: 'request', index: request - 1 })}>
                <span>
                  <i className={'dot' + (i ? ' repeat' : '')} />
                  Row {format(row + 1)}
                </span>
                <span>
                  Request {pad(request)} <ArrowRight />
                </span>
              </button>
            )
          })}
        </div>
      )}
      <p className="explanation">
        {missing
          ? 'The server delivered this account. Earlier repeats filled the export before this row could be written.'
          : match !== undefined
            ? 'The same public key appears in both rows. The exporter kept its partial results when the scan restarted.'
            : 'This account appears once in the finished file.'}
      </p>
    </div>
  )
}

function FixCode() {
  return (
    <div className="code-info">
      <h3>Restart with empty rows</h3>
      <p className="explanation">
        Clear the previous attempt before reading page one again. Write the CSV only after a
        complete scan.
      </p>
      <pre className="diff">
        {`const rows: string[] = []
for (let attempt = 1; attempt <= 2; attempt++) {
`}
        <strong>{'+ rows.length = 0'}</strong>
        {`
  try {
    for await (const a of scan()) {
      rows.push(a.pubkey)
    }
    return toCsv(rows)
  } catch (err) {
    if (attempt === 2 || !isRateLimit(err)) throw err
    await wait(100)
  }
}`}
      </pre>
      <a
        className="quiet fine"
        href={REPO + '/blob/main/src/node/exporter.ts'}
        target="_blank"
        rel="noreferrer"
      >
        View the SDK example <ArrowRight />
      </a>
    </div>
  )
}

type Props = {
  view: View
  policy: Policy
  selection: Selection
  select: (v: Selection) => void
  toggle: () => void
  playing: boolean
}
export function Inspector({ view, policy, selection, select, toggle, playing }: Props) {
  const clean = policy === 'discard'
  const failed = view.record.scenario.page - 1
  const { steps } = view.record
  return (
    <aside className="surface inspector" id="inspector" aria-label="Inspector">
      <div className="section-head flex items-center justify-between">
        <h2 className="flex items-center gap-2">
          <Braces /> Inspector
        </h2>
        {selection.kind === 'request' ? (
          <div className="flex gap-1">
            <button
              className="icon-btn"
              aria-label="Previous request"
              disabled={playing || selection.index === 0}
              onClick={() => select({ kind: 'request', index: selection.index - 1 })}
            >
              <ArrowLeft />
            </button>
            <button
              className="icon-btn"
              aria-label="Next request"
              disabled={playing || selection.index === steps.length - 1}
              onClick={() => select({ kind: 'request', index: selection.index + 1 })}
            >
              <ArrowRight />
            </button>
          </div>
        ) : (
          <button className="quiet" onClick={() => select({ kind: 'request', index: failed })}>
            <ArrowLeft /> Rate limit
          </button>
        )}
      </div>
      <div className="detail" key={selection.kind}>
        {selection.kind === 'code' ? (
          <FixCode />
        ) : selection.kind === 'request' ? (
          <>
            <RequestInfo step={steps[selection.index]!} index={selection.index} />
            <p className="explanation">
              {steps[selection.index]!.code ? (
                <>
                  The SDK reported a rate limit on <strong>page {failed + 1}</strong>. The exporter
                  restarted{' '}
                  {clean
                    ? 'with an empty list. Each account appears once.'
                    : 'but kept the first ' + format(failed * PAGE_SIZE) + ' rows.'}
                </>
              ) : (
                <>
                  {selection.index === steps.length - 1
                    ? 'The final cursor is null. The server sent every page.'
                    : 'The exporter received 1,000 accounts and a cursor for the next page.'}
                </>
              )}
            </p>
          </>
        ) : (
          <RowInfo view={view} selection={selection} select={select} />
        )}
      </div>
      <div className="policy">
        <div className="flex items-center justify-between gap-2">
          <span className="policy-name">{clean ? 'Clean restart' : 'On restart'}</span>
          <button
            className="quiet"
            disabled={playing}
            onClick={() =>
              select(
                selection.kind === 'code' ? { kind: 'request', index: failed } : { kind: 'code' },
              )
            }
          >
            <Code2 />
            {selection.kind === 'code' ? 'Hide code' : 'See code'}
          </button>
        </div>
        <button
          className={'btn full ' + (clean ? 'secondary' : 'primary')}
          disabled={playing}
          onClick={toggle}
        >
          {clean ? (
            <>
              <RotateCcw /> Keep partial rows
            </>
          ) : (
            <>
              Discard partial rows <ArrowRight />
            </>
          )}
        </button>
      </div>
    </aside>
  )
}
