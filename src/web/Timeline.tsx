import { Fragment } from 'react'
import { Check, CircleAlert, RotateCcw, X } from 'lucide-react'
import type { Step } from '../core/fixture'
import { pad } from './model'

type Props = {
  steps: Step[]
  highlight: number[]
  cursor: number | null
  onSelect: (index: number) => void
}

export function Timeline({ steps, highlight, cursor, onSelect }: Props) {
  return (
    <section className="timeline surface" aria-labelledby="timeline-title">
      <div className="section-head flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 id="timeline-title">Request timeline</h2>
          <span className="count">
            {cursor ?? steps.length}
            {cursor !== null ? '/' + steps.length : ''} requests
          </span>
        </div>
        <div className="legend flex items-center">
          <span>
            <i className="dot" />
            Success
          </span>
          <span>
            <CircleAlert />
            Rate limited
          </span>
          <span>
            <RotateCcw />
            Restart
          </span>
        </div>
      </div>
      <div className={'request-rail' + (steps.length > 14 ? ' long' : '')}>
        {steps.map((step, i) => {
          const restart = step.page === 1 && i > 0
          const muted = cursor !== null && i >= cursor
          const active = highlight.includes(i) && !muted
          return (
            <Fragment key={i}>
              {restart && (
                <div
                  className={'restart' + (muted ? ' pending' : '')}
                  aria-label="Scan restarted"
                  role="img"
                >
                  <RotateCcw />
                </div>
              )}
              <button
                className={
                  'request' +
                  (step.code ? ' error' : '') +
                  (muted ? ' pending' : '') +
                  (active ? ' selected' : '')
                }
                aria-label={
                  'Request ' +
                  (i + 1) +
                  ', page ' +
                  pad(step.page) +
                  ', ' +
                  (step.code ? 'rate limited' : 'success')
                }
                aria-pressed={active}
                disabled={cursor !== null}
                title={
                  'Request ' +
                  (i + 1) +
                  ' · Page ' +
                  step.page +
                  (step.code ? ' · Rate limited' : ' · 1,000 accounts')
                }
                onClick={() => onSelect(i)}
              >
                {step.code ? <X /> : <Check />}
                <span>{pad(step.page)}</span>
              </button>
            </Fragment>
          )
        })}
      </div>
    </section>
  )
}
