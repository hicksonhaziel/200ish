import { useState } from 'react'
import { PAGE_SIZE } from '../core/fixture'
import { format, pad, type View } from './model'
import { moveInGroup } from './navigation'

type Props = {
  view: View
  cursor: number | null
  clean: boolean
  selected: number[]
  preview: number[]
  peek: (requests: number[]) => void
  jump: (index: number) => void
  showMissing: (index: number) => void
  showPair: (index: number) => void
}

function hint(view: View, requests: number[]) {
  if (!requests.length) return '1 square = 10 rows'
  const frame = view.frames[requests[0]!]
  if (!frame) return '1 square = 10 rows'
  const label = 'Req ' + requests.map((i) => pad(i + 1)).join(' + ')
  switch (frame.disposition) {
    case 'limited':
      return label + ' · Rate limited'
    case 'discarded':
      return label + ' · Cleared on restart'
    case 'trimmed':
      return label + ' · Cut off'
    default: {
      const b = view.blocks.find((b) => b.request === frame.request)!
      return (
        label +
        (requests.length > 1
          ? ' · Two copies'
          : ' · Rows ' + format(b.offset + 1) + '–' + format(b.offset + PAGE_SIZE))
      )
    }
  }
}

export function FileMap({
  view,
  cursor,
  clean,
  selected,
  preview,
  peek,
  jump,
  showMissing,
  showPair,
}: Props) {
  const [expected, setExpected] = useState(false)
  const [focus, setFocus] = useState(0)
  const { blocks, record } = view
  const playing = cursor !== null
  const byPage = expected && !playing
  const firstAttempt = playing && clean && cursor <= record.scenario.page
  return (
    <div className="account-map">
      <div className="map-head flex items-center justify-between gap-2">
        <div className="map-options" role="group" aria-label="Arrange pages">
          <button disabled={playing} aria-pressed={!byPage} onClick={() => setExpected(false)}>
            File order
          </button>
          <button disabled={playing} aria-pressed={byPage} onClick={() => setExpected(true)}>
            By page
          </button>
        </div>
        <span className="map-unit">
          {byPage && !preview.length ? '↻ Repeated · – Missing' : hint(view, preview)}
        </span>
      </div>
      <div
        className="block-grid"
        role="toolbar"
        aria-label={byPage ? 'Expected pages' : 'Pages in file order'}
        onKeyDown={(e) => moveInGroup(e, false)}
      >
        {blocks.map((b, i) => {
          const page = byPage ? i + 1 : b.page
          const copies = byPage ? blocks.filter((block) => block.page === page) : [b]
          const missing = !copies.length
          const repeated = byPage ? copies.length > 1 : b.repeated
          const sources = missing
            ? [record.steps.findIndex((s) => s.page === page && !s.code)]
            : copies.map((block) => block.request - 1)
          const active = !playing && sources.some((n) => selected.includes(n))
          const linked = !playing && sources.some((n) => preview.includes(n))
          const pending =
            playing &&
            !(firstAttempt && i < cursor && i < record.scenario.page - 1) &&
            b.request > cursor
          const name = byPage
            ? 'Page ' +
              pad(page) +
              (missing ? ', missing' : repeated ? ', repeated in file' : ', present once')
            : 'File rows ' +
              format(i * PAGE_SIZE + 1) +
              '–' +
              format((i + 1) * PAGE_SIZE) +
              ', page ' +
              pad(page) +
              (repeated ? ', repeated' : '')
          function open() {
            if (missing) showMissing(i * PAGE_SIZE)
            else if (byPage && repeated) showPair(copies[1]!.offset)
            else jump(copies[0]!.offset)
          }
          return (
            <button
              key={i}
              tabIndex={focus === i ? 0 : -1}
              className={
                'block-page' +
                (repeated ? ' repeated' : '') +
                (missing ? ' gap-page' : '') +
                (pending ? ' pending' : '') +
                (active ? ' selected' : '') +
                (linked ? ' linked' : '')
              }
              onClick={open}
              onFocus={() => {
                setFocus(i)
                peek(sources)
              }}
              onBlur={() => peek([])}
              onPointerEnter={(e) => {
                if (!playing && e.pointerType !== 'touch') peek(sources)
              }}
              onPointerLeave={() => peek([])}
              aria-label={name}
              aria-pressed={active}
              disabled={playing}
              title={name}
            >
              <svg viewBox="0 0 59 59" aria-hidden="true">
                <defs>
                  <pattern id={'unit-' + i} patternUnits="userSpaceOnUse" width="6" height="6">
                    {missing ? (
                      <path d="M0 6L6 0" stroke="currentColor" strokeWidth="1.8" />
                    ) : (
                      <rect width="4.65" height="4.65" rx="1.65" fill="currentColor" />
                    )}
                  </pattern>
                </defs>
                <rect width="59" height="59" fill={'url(#unit-' + i + ')'} />
              </svg>
              <span>
                <i aria-hidden="true">{pending ? '' : missing ? '– ' : repeated ? '↻ ' : ''}</i>
                {pending ? '–' : pad(page)}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
