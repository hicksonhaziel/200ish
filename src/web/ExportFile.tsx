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

function MapBlock({
  page,
  repeated,
  active,
  onClick,
  pending,
  index,
  playing,
}: {
  page: number
  repeated: boolean
  active: boolean
  onClick: () => void
  pending: boolean
  index: number
  playing: boolean
}) {
  const title =
    'File rows ' +
    format(index * PAGE_SIZE + 1) +
    '–' +
    format((index + 1) * PAGE_SIZE) +
    ', page ' +
    page +
    (repeated ? ', repeated' : '')
  return (
    <button
      className={
        'block-page' +
        (repeated ? ' repeated' : '') +
        (active ? ' selected' : '') +
        (pending ? ' pending' : '')
      }
      onClick={onClick}
      aria-label={(repeated ? '↻ ' : '') + pad(page) + ' · ' + title}
      aria-pressed={active}
      disabled={playing}
      title={title}
    >
      <svg viewBox="0 0 59 59" aria-hidden="true">
        <defs>
          <pattern id={'unit-' + index} patternUnits="userSpaceOnUse" width="6" height="6">
            <rect width="4.7" height="4.7" rx=".85" fill="currentColor" />
          </pattern>
        </defs>
        <rect width="59" height="59" fill={'url(#unit-' + index + ')'} />
      </svg>
      <span>{pending ? '–' : (repeated ? '↻ ' : '') + pad(page)}</span>
    </button>
  )
}

type FileProps = {
  view: View
  selection: Selection
  select: (s: Selection) => void
  cursor: number | null
  clean: boolean
  firstPair: boolean
}

export function ExportFile({ view, selection, select, cursor, clean, firstPair }: FileProps) {
  const [filter, setFilter] = useState<Filter>(firstPair ? 'Repeated' : 'All rows')
  const [start, setStart] = useState(0)
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(firstPair)
  const [searching, setSearching] = useState(false)
  const { record, blocks, ids, expected, repeats, pairs, missing } = view
  const output = record.output!
  const playing = cursor !== null
  const { page } = record.scenario
  const history = record.steps
  const complete = !output.repeated && !output.missing && !output.unexpected
  const taking = cursor === null ? blocks : blocks.filter((b) => b.request <= cursor)
  const pendingFirst = playing && clean && cursor <= page
  const visibleRows = pendingFirst
    ? Math.min(cursor, page - 1) * PAGE_SIZE
    : taking.length * PAGE_SIZE
  const unique = pendingFirst ? visibleRows : new Set(taking.map((b) => b.page)).size * PAGE_SIZE

  function changeFilter(value: Filter) {
    setStart(0)
    setFocused(false)
    setFilter(value)
    setQuery('')
  }

  function showPair() {
    const { repeat } = output.firstRepeat!
    setFocused(true)
    setQuery('')
    setSearching(false)
    setStart(0)
    setFilter('Repeated')
    select({ kind: 'row', index: repeat - 1 })
  }

  const absent = filter === 'Missing'
  const prefix = absent ? expected : ids
  const search = query.trim()
  const subset =
    focused && output.firstRepeat
      ? [output.firstRepeat.original - 1, output.firstRepeat.repeat - 1]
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
  const highlighted =
    selection.kind === 'row'
      ? [selection.index, pairs.get(selection.index)]
          .filter((x): x is number => x !== undefined)
          .map((i) => Math.floor(i / PAGE_SIZE))
      : []
  const currentRequest = selection.kind === 'request' ? selection.index + 1 : 0

  return (
    <section id="export" className="file surface" aria-label="Exported accounts">
      <div className="section-head flex items-center justify-between">
        <div className="filename flex items-center gap-3">
          <h2 className="flex items-center gap-2">
            <FileSpreadsheet />
            accounts.csv
          </h2>
          {playing ? (
            <span className="badge running">Scanning…</span>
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
      <div className="account-map">
        <div className="map-head flex items-center justify-between gap-2">
          <span className="kicker">Pages in file order</span>
          <span className="map-unit">1 square = 10 rows</span>
        </div>
        <div className="block-grid">
          {blocks.map((b, i) => {
            const first = pendingFirst && i < cursor && i < page - 1
            return (
              <MapBlock
                key={i}
                index={i}
                page={b.page}
                repeated={b.repeated}
                playing={playing}
                pending={!first && playing && b.request > cursor}
                active={!playing && (highlighted.includes(i) || b.request === currentRequest)}
                onClick={() => jump(b.offset)}
              />
            )
          })}
        </div>
      </div>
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
                  changeFilter('All rows')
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
                <button className="quiet find" onClick={showPair}>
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
                  changeFilter('All rows')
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
              : pendingFirst
                ? block + 1
                : blocks[block]!.request
            const selected =
              selection.kind === (absent ? 'missing' : 'row') && selection.index === i
            const linked = !absent && selection.kind === 'row' && match === selection.index
            return (
              <tr
                key={i}
                className={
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
                  {focused
                    ? repeated
                      ? 'Repeat'
                      : 'Original'
                    : absent
                      ? 'Missing'
                      : repeated
                        ? '↻ Row ' + format(match + 1)
                        : 'Req ' + pad(request)}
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
