import { Fragment, useState } from 'react'
import { Check, CornerDownRight, X } from 'lucide-react'
import { PAGE_COUNT, type Step } from '../core/fixture'
import { moveInGroup } from './navigation'
import { pad } from './model'

const pages = Array.from({ length: PAGE_COUNT }, (_, i) => i + 1)

// Start a new row when a cursor moves back or is tried again. This works for
// a retry of the same page as well as a full restart from page one.
function layout(steps: Step[]) {
  const rows: number[][] = []
  steps.forEach(({ page }, i) => {
    if (!i || steps[i - 1]!.page >= page) rows.push([])
    rows.at(-1)![page - 1] = i
  })
  return rows
}

export function Requests({ steps }: { steps: Step[] }) {
  const [selected, select] = useState<number | null>(null)
  const failure = steps.findIndex((s) => s.code)
  const index = selected ?? (failure >= 0 ? failure : steps.length - 1)
  const current = steps[index]
  if (!current) return <p className="fine">No accepted requests yet.</p>
  return (
    <div className="visits">
      <div
        className="visit-grid"
        role="toolbar"
        aria-label="Requests by page"
        onKeyDown={(e) => moveInGroup(e)}
      >
        <span>Page</span>
        {pages.map((p) => (
          <span key={p}>{pad(p)}</span>
        ))}
        {layout(steps).map((row, r) => (
          <Fragment key={r}>
            <span>{r ? <CornerDownRight aria-label="New pass" /> : 'Req.'}</span>
            {pages.map((p) => {
              const i = row[p - 1]
              if (i === undefined) return <i key={p} aria-hidden="true" />
              const s = steps[i]!
              const label =
                'Request ' +
                pad(i + 1) +
                ', page ' +
                p +
                ', visit ' +
                s.visit +
                (s.code ? ', rate limited' : ', 1,000 accounts')
              return (
                <button
                  key={p}
                  tabIndex={index === i ? 0 : -1}
                  aria-label={label}
                  title={label}
                  aria-pressed={index === i}
                  className={s.code ? 'limit' : ''}
                  onClick={() => select(i)}
                >
                  {s.code ? <X /> : <Check />}
                  {pad(i + 1)}
                </button>
              )
            })}
          </Fragment>
        ))}
      </div>
      <div className="visit-detail" role="status">
        <b>Request {pad(index + 1)}</b>
        <span>
          Page {current.page} · Visit {current.visit}
        </span>
        <div className="status-line">
          <span className="transport">
            <Check />
            HTTP 200 OK
          </span>
          {current.code ? (
            <span className="rpc-error">
              <X />
              RPC {current.code}
            </span>
          ) : (
            <span className="transport">
              <Check />
              1,000 accounts
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
