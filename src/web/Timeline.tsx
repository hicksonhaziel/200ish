import { Fragment, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight, Check, CircleAlert, RotateCcw, X } from 'lucide-react'
import type { Step } from '../core/fixture'
import type { Snapshot } from '../core/replay'
import { moveInGroup } from './navigation'
import { format, pad } from './model'

type Props = {
  children: ReactNode
  preview: number[]
  peek: (requests: number[]) => void
  steps: Step[]
  highlight: number[]
  cursor: number | null
  onSelect: (index: number) => void
  paused: boolean
  frame: Snapshot | null
  seek: (request: number) => void
  finish: () => void
}

export function Timeline({
  steps,
  highlight,
  cursor,
  onSelect,
  frame,
  paused,
  seek,
  finish,
  children,
  preview,
  peek,
}: Props) {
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
        {frame ? (
          <button
            className="quiet end-replay"
            onClick={() => {
              finish()
              document.querySelector<HTMLButtonElement>('.replay')?.focus()
            }}
          >
            End replay <X />
          </button>
        ) : (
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
        )}
      </div>
      <div
        className={'request-rail' + (steps.length > 14 ? ' long' : '')}
        role="toolbar"
        aria-label="Requests in order"
        onKeyDown={(e) => moveInGroup(e)}
      >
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
                  (active ? ' selected' : '') +
                  (preview.includes(i) ? ' linked' : '')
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
                tabIndex={i === (highlight[0] ?? 0) ? 0 : -1}
                onPointerEnter={(e) => {
                  if (cursor === null && e.pointerType === 'mouse') peek([i])
                }}
                onPointerLeave={() => peek([])}
                onFocus={() => {
                  if (cursor === null) peek([i])
                }}
                onBlur={() => peek([])}
                title={
                  'Request ' +
                  (i + 1) +
                  ' · Page ' +
                  step.page +
                  (step.code ? ' · Rate limited' : ' · 1,000 accounts')
                }
                onClick={() => onSelect(i)}
              >
                {muted ? null : step.code ? <X /> : <Check />}
                <span>{pad(step.page)}</span>
              </button>
            </Fragment>
          )
        })}
      </div>
      {frame && (
        <div className="scrubber">
          <div className="scrub-buttons">
            <button
              aria-label="Step backward"
              title="Previous step"
              className="icon-btn"
              disabled={frame.request === 1}
              onClick={() => seek(frame.request - 1)}
            >
              <ChevronLeft />
            </button>
            <span className="mono">
              {pad(frame.request)}/{steps.length}
            </span>
            <button
              aria-label="Step forward"
              title="Next step"
              className="icon-btn"
              disabled={frame.request === steps.length}
              onClick={() => seek(frame.request + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="step-meaning" aria-live={paused ? 'polite' : 'off'}>
            <strong>Attempt {frame.attempt}</strong>
            <span>
              {frame.disposition === 'limited'
                ? 'Rate limit · No rows added'
                : frame.overCap
                  ? format(frame.overCap) + ' rows beyond the file limit'
                  : frame.cleared
                    ? format(frame.cleared) + ' partial rows cleared'
                    : frame.disposition === 'repeated'
                      ? '1,000 repeated rows added'
                      : '1,000 new accounts added'}
            </span>
          </div>
          <div className="scrub-counts">
            <span>{format(frame.received)} received</span>
            <span>{format(frame.visible)} in file</span>
          </div>
        </div>
      )}
      {children}
    </section>
  )
}
