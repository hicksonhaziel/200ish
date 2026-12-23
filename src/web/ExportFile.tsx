import { useState } from 'react'
import {
  ArrowDownToLine,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  FileSpreadsheet,
  LocateFixed,
  Search,
  X,
} from 'lucide-react'
import { PAGE_SIZE, TOTAL } from '../core/fixture'
import { toCsv } from '../core/simulate'
import { download, format, pad, shorten, type Selection, type View } from './model'
import { FileMap } from './FileMap'
import { CopyButton } from './components'

const PER_PAGE = 5
const filters = ['All rows', 'Repeated', 'Missing'] as const
type Filter = (typeof filters)[number]

export function Counts({
  rows,
  unique,
  repeated,
  missing,
  partial = false,
}: {
  rows: number
  unique: number
  repeated: number
  missing: number
  partial?: boolean
}) {
  return (
    <div className="counts">
      {[
        ['Total rows', rows],
        ['Unique IDs', unique],
        ['Repeated', repeated],
        ['Missing', partial ? null : missing],
      ].map(([label, value], i) => (
        <div key={label} className="metric">
          <span>{label}</span>
          <b className={i > 1 && value ? 'warning' : ''}>
            {typeof value === 'number' ? format(value) : '—'}
          </b>
        </div>
      ))}
    </div>
  )
}

type FileProps = {
  selected: number[]
  preview: number[]
  peek: (requests: number[]) => void
  view: View
  selection: Selection
  select: (s: Selection) => void
  cursor: number | null
  clean: boolean
  firstPair: boolean
  paused: boolean
}

export function ExportFile({
  view,
  selected,
  preview,
  peek,
  selection,
  select,
  cursor,
  clean,
  firstPair,
  paused,
}: FileProps) {
  const [filter, setFilter] = useState<Filter>(firstPair ? 'Repeated' : 'All rows')
  const [start, setStart] = useState(0)
  const [query, setQuery] = useState('')
  const [pair, setPair] = useState<number | null>(
    firstPair ? view.record.output!.firstRepeat!.repeat - 1 : null,
  )
  const focused = pair !== null
  const [searching, setSearching] = useState(false)
  const { record, blocks, ids, expected, repeats, pairs, missing } = view
  const output = record.output!
  const playing = cursor !== null
  const history = record.steps
  const complete = !output.repeated && !output.missing && !output.unexpected
  const frame = cursor === null ? null : view.frames[cursor - 1]!
  const visibleRows = frame?.visible ?? output.rows
  const unique = frame?.unique ?? output.unique

  function changeFilter(value: Filter) {
    setStart(0)
    setPair(null)
    setFilter(value)
    setQuery('')
  }

  function showMissing(index: number) {
    setSearching(false)
    changeFilter('Missing')
    setStart(missing.indexOf(index))
    select({ kind: 'missing', index })
  }

  function showPair(index: number) {
    setPair(index)
    setQuery('')
    setSearching(false)
    setStart(0)
    setFilter('Repeated')
    select({ kind: 'row', index })
  }

  const absent = filter === 'Missing'
  const prefix = absent ? expected : ids
  const search = query.trim()
  const subset = focused
    ? [pairs.get(pair)!, pair]
    : absent
      ? missing
      : filter === 'Repeated'
        ? repeats
        : null
  const matched = search
    ? (subset ?? Array.from(ids.keys())).filter((i) => {
        return /^[0-9,]+$/.test(search)
          ? String(i + 1) === search.replaceAll(',', '')
          : prefix[i]!.includes(search)
      })
    : subset
  const size = matched?.length ?? visibleRows
  const rows = matched
    ? matched.slice(start, start + PER_PAGE)
    : Array.from({ length: Math.max(0, Math.min(PER_PAGE, size - start)) }, (_, i) => start + i)
  function jump(index: number) {
    setSearching(false)
    changeFilter('All rows')
    setStart(index)
    select({ kind: 'row', index })
  }

  return (
    <section id="export" className="file surface" aria-label="Exported accounts">
      <div className="section-head flex items-center justify-between">
        <div className="filename flex items-center gap-3">
          <h2 className="flex items-center gap-2">
            <FileSpreadsheet />
            accounts.csv
          </h2>
          {playing ? (
            <span className="badge running">{paused ? 'Paused' : 'Scanning…'}</span>
          ) : complete ? (
            <span className="badge good">
              <Check />
              Verified
            </span>
          ) : (
            <span className="badge bad">
              <CircleAlert />
              Integrity failed
            </span>
          )}
        </div>
        <button
          className="quiet download"
          aria-label="Download CSV"
          disabled={playing}
          onClick={() => download('accounts.csv', toCsv(ids), 'text/csv')}
        >
          <ArrowDownToLine />
          <span>CSV</span>
        </button>
      </div>
      {playing ? (
        <Counts
          rows={visibleRows}
          unique={unique}
          repeated={visibleRows - unique}
          missing={0}
          partial
        />
      ) : (
        <Counts {...output} />
      )}
      <FileMap
        view={view}
        selected={selected}
        preview={preview}
        peek={peek}
        jump={jump}
        showMissing={showMissing}
        showPair={showPair}
        cursor={cursor}
        clean={clean}
      />
      <div className="data-tools flex items-center justify-between gap-2">
        {searching ? (
          <div className="search-row">
            <Search />
            <input
              autoFocus
              aria-label="Search rows"
              placeholder="Row number or public key"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearching(false)
                  changeFilter(filter)
                }
              }}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setStart(0)
              }}
            />
            <button
              className="icon-btn"
              aria-label="Close search"
              onClick={() => {
                setSearching(false)
                setQuery('')
                setStart(0)
              }}
            >
              <X />
            </button>
          </div>
        ) : (
          <>
            <div role="group" aria-label="Filter rows" className="row-filters flex items-center">
              {filters.map((name) => (
                <button
                  key={name}
                  aria-pressed={filter === name}
                  disabled={playing}
                  onClick={() => changeFilter(name)}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="table-actions flex items-center gap-2">
              {!complete && !playing && !focused && (
                <button
                  className="quiet find"
                  onClick={() => showPair(output.firstRepeat!.repeat - 1)}
                >
                  <LocateFixed />
                  Find first repeat
                </button>
              )}
              {focused && (
                <button className="quiet" onClick={() => changeFilter('Repeated')}>
                  All repeats <X />
                </button>
              )}
              <button
                className="icon-btn"
                disabled={playing}
                aria-label="Search rows"
                onClick={() => {
                  changeFilter(filter)
                  setSearching(true)
                }}
              >
                <Search />
              </button>
            </div>
          </>
        )}
      </div>
      <table className="rows">
        <thead>
          <tr>
            <th>{absent ? 'Fixture' : 'Row'}</th>
            <th>Public key</th>
            <th>Page</th>
            <th>{absent || focused ? 'Status' : 'Source'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => {
            const key = prefix[i]!
            const match = pairs.get(i)
            const repeated = !absent && match !== undefined && match < i
            const block = Math.floor(i / PAGE_SIZE)
            const p = absent ? block + 1 : blocks[block]!.page
            const request = absent
              ? history.findIndex((s) => s.page === p && !s.code) + 1
              : (frame?.sourceRequests[block] ?? blocks[block]!.request)
            const selected =
              selection.kind === (absent ? 'missing' : 'row') && selection.index === i
            const linked = !absent && selection.kind === 'row' && match === selection.index
            return (
              <tr
                key={i}
                onPointerEnter={(e) => {
                  if (!playing && e.pointerType === 'mouse') peek([request - 1])
                }}
                onPointerLeave={() => peek([])}
                onFocus={() => peek([request - 1])}
                onBlur={() => peek([])}
                className={
                  (preview.includes(request - 1) ? 'source-peek ' : '') +
                  (selected || linked || focused ? 'linked ' : '') +
                  (repeated || absent ? 'duplicate' : '')
                }
              >
                <td>{format(i + 1)}</td>
                <td>
                  <div className="id-cell">
                    <button
                      disabled={playing}
                      onClick={() => select({ kind: absent ? 'missing' : 'row', index: i })}
                      title={key}
                    >
                      <span className="sr-only">
                        Inspect {absent ? 'missing ' : ''}row {i + 1}{' '}
                      </span>
                      <span className="long-id">{shorten(key, 10)}</span>
                      <span className="short-id">{shorten(key, 5)}</span>
                    </button>
                    <CopyButton label={'Copy ID at row ' + (i + 1)} text={key} />
                  </div>
                </td>
                <td>{pad(p)}</td>
                <td>
                  {focused ? (
                    repeated ? (
                      'Repeat'
                    ) : (
                      'Original'
                    )
                  ) : absent ? (
                    'Missing'
                  ) : (
                    <button
                      className="row-source"
                      disabled={playing}
                      title={repeated ? 'Show both rows' : 'Inspect source request'}
                      onClick={() =>
                        repeated ? showPair(i) : select({ kind: 'request', index: request - 1 })
                      }
                    >
                      {repeated ? '↻ Row ' + format(match + 1) : 'Req ' + pad(request)}
                    </button>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
      {!rows.length ? (
        <div className="empty">
          {playing
            ? 'Waiting for the next page…'
            : search
              ? 'No matching account or row.'
              : absent
                ? 'Every expected account is present.'
                : 'No repeated rows.'}
        </div>
      ) : null}
      {focused ? (
        <div className="pair-note">
          One public key appears in both rows. Select a row to follow its requests.
        </div>
      ) : (
        <div className="pager flex items-center justify-between">
          <span>
            {size
              ? format(start + 1) +
                '–' +
                format(Math.min(size, start + PER_PAGE)) +
                ' of ' +
                format(size)
              : '0 rows'}
          </span>
          <div className="flex items-center gap-1">
            <button
              aria-label="Previous rows"
              className="icon-btn"
              disabled={playing || start === 0}
              onClick={() => setStart(Math.max(0, start - PER_PAGE))}
            >
              <ChevronLeft />
            </button>
            <button
              aria-label="Next rows"
              className="icon-btn"
              disabled={playing || start + PER_PAGE >= size}
              onClick={() => setStart(start + PER_PAGE)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      {!playing && complete && <span className="sr-only">All {format(TOTAL)} IDs found once.</span>}
    </section>
  )
}
