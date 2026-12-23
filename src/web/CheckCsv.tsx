import { useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Copy,
  FileSpreadsheet,
  FolderOpen,
  Search,
  Upload,
  X,
} from 'lucide-react'
import { CSV_LIMIT, analyzeCsv, csvColumns, type CsvAnalysis, type CsvReport } from '../core/csv'
import { PAGE_SIZE } from '../core/fixture'
import { toCsv } from '../core/simulate'
import { CopyButton } from './components'
import { Counts } from './ExportFile'
import { format, pad, download } from './model'

type Document = { id: number; name: string; text: string; columns: string[]; example: boolean }
type Issue = 'Repeated' | 'Missing' | 'Unexpected'
const issues: Issue[] = ['Repeated', 'Missing', 'Unexpected']
const perPage = 5

function reportText({ output: o, complete, pages }: CsvReport) {
  return [
    '**200ish · CSV check** — ' + (complete ? 'Complete' : 'Incomplete'),
    'Fixture IDs only. No request history.',
    '',
    format(o.rows) +
      ' data rows · ' +
      format(o.unique) +
      ' unique IDs · ' +
      format(o.repeated) +
      ' repeated rows · ' +
      format(o.missing) +
      ' missing IDs · ' +
      format(o.unexpected) +
      ' unexpected IDs',
    ...(o.firstRepeat
      ? [
          'Row ' +
            format(o.firstRepeat.repeat) +
            ' repeats row ' +
            format(o.firstRepeat.original) +
            '.',
        ]
      : []),
    ...pages
      .filter((p) => p.missing || p.repeated)
      .map(
        (p) =>
          '- Page ' +
          p.page +
          ' · ' +
          format(p.repeated) +
          ' repeated · ' +
          format(p.missing) +
          ' missing',
      ),
  ].join('\n')
}

function Coverage({
  pages,
  selected,
  choose,
}: {
  pages: CsvReport['pages']
  selected: number | null
  choose: (page: number | null) => void
}) {
  const current = selected === null ? null : pages[selected - 1]
  return (
    <div className="coverage">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h3>Fixture coverage</h3>
        <span className="fine">1,000 expected per page</span>
      </div>
      <div className="coverage-pages">
        {pages.map((p) => (
          <button
            key={p.page}
            className={
              'coverage-page' + (p.repeated ? ' has-repeats' : '') + (p.missing ? ' has-gaps' : '')
            }
            onClick={() => choose(selected === p.page ? null : p.page)}
            aria-pressed={p.page === selected}
            title={
              format(p.present) +
              ' present · ' +
              format(p.repeated) +
              ' repeated · ' +
              format(p.missing) +
              ' missing'
            }
          >
            <span aria-hidden="true">
              {p.repeated ? (
                '+' + format(p.repeated)
              ) : p.missing ? (
                '−' + format(p.missing)
              ) : (
                <Check />
              )}
            </span>
            <span className="coverage-track" aria-hidden="true">
              <span style={{ height: (p.present / PAGE_SIZE) * 100 + '%' }} />
            </span>
            <span>
              <span className="sr-only">Page </span>
              {pad(p.page)}
              <span className="sr-only">
                , {format(p.present)} present, {format(p.repeated)} repeated, {format(p.missing)}{' '}
                missing
              </span>
            </span>
          </button>
        ))}
      </div>
      <div className="coverage-key">
        <span>
          <i />
          Present
        </span>
        <span>
          <i className="extra" />
          Repeated
        </span>
        <span>
          <i className="gap" />
          Missing
        </span>
      </div>
      <p className="fine" role="status">
        {current
          ? 'Page ' +
            pad(current.page) +
            ' · ' +
            format(current.present) +
            ' present · ' +
            format(current.repeated) +
            ' repeated · ' +
            format(current.missing) +
            ' missing'
          : 'Select a page to inspect the IDs that belong to it.'}
      </p>
    </div>
  )
}

function Findings({ analysis, example }: { analysis: CsvAnalysis; example: boolean }) {
  const { report, repeats, missing, unexpected } = analysis
  const { output: o, complete, pages } = report
  const [selected, setSelected] = useState<number | null>(null)
  const [mode, setMode] = useState<Issue>(
    repeats.length ? 'Repeated' : missing.length ? 'Missing' : 'Unexpected',
  )
  const [start, setStart] = useState(0)
  const [query, setQuery] = useState('')
  const target = query ? Number(query.replaceAll(',', '')) : null
  const repeated = useMemo(
    () =>
      repeats.filter(
        (r) =>
          (!selected || r.page === selected) &&
          (target === null || r.row === target || r.original === target),
      ),
    [selected, repeats, target],
  )
  const gaps = useMemo(
    () =>
      missing.filter(
        (r) => (!selected || r.page === selected) && (target === null || r.position === target),
      ),
    [selected, missing, target],
  )
  const unknown = useMemo(
    () => (target === null ? unexpected : unexpected.filter((r) => r.row === target)),
    [unexpected, target],
  )
  const size =
    mode === 'Repeated' ? repeated.length : mode === 'Missing' ? gaps.length : unknown.length
  function filter(which: Issue) {
    if (which === 'Unexpected') setSelected(null)
    setQuery('')
    setMode(which)
    setStart(0)
  }
  function choose(p: number | null) {
    setQuery('')
    setSelected(p)
    setStart(0)
    if (p)
      setMode(pages[p - 1]!.repeated ? 'Repeated' : pages[p - 1]!.missing ? 'Missing' : 'Repeated')
  }
  return (
    <>
      <div className="workspace csv-layout">
        <section className="surface file-analysis">
          <div className="section-head flex items-center justify-between">
            <h2>{example ? 'Example CSV' : 'File check'}</h2>
            <span className={'badge ' + (complete ? 'good' : 'bad')}>
              {complete ? (
                <>
                  <Check />
                  Complete
                </>
              ) : (
                <>
                  <CircleAlert />
                  Incomplete
                </>
              )}
            </span>
          </div>
          <Counts {...o} />
          <Coverage pages={pages} selected={selected} choose={choose} />
          <div className="csv-callout">
            <strong>
              {complete
                ? 'All 10,000 fixture IDs appear exactly once.'
                : o.missing === 10000 && o.rows > 0
                  ? 'No fixture IDs matched.'
                  : o.unexpected
                    ? format(o.unexpected) +
                      ' unexpected IDs · ' +
                      format(o.missing) +
                      ' missing IDs'
                    : o.repeated
                      ? 'Repeated rows in the export'
                      : 'The CSV is missing expected accounts.'}
            </strong>
            <p>
              {complete
                ? o.inOrder
                  ? 'The rows also match fixture order.'
                  : 'The IDs are complete in a different order.'
                : o.missing === 10000 && o.rows > 0
                  ? 'Check the account column and confirm this export came from the 200ish fixture.'
                  : o.firstRepeat
                    ? 'Data row ' +
                      format(o.firstRepeat.repeat) +
                      ' repeats row ' +
                      format(o.firstRepeat.original) +
                      '.'
                    : 'Inspect the flagged rows to see where the file differs.'}
            </p>
          </div>
        </section>
        <aside className="surface issue-panel">
          <div className="section-head flex items-center justify-between">
            <h2>Row details</h2>
            {selected ? (
              <button className="quiet" onClick={() => choose(null)}>
                Page {pad(selected)} <X />
              </button>
            ) : (
              <span className="fine">All pages</span>
            )}
          </div>
          {complete ? (
            <div className="issue-ok">
              <Check />
              <h3>No discrepancies</h3>
              <p>
                All ten pages are represented. To check retry behavior too, run the test against the
                local fixture.
              </p>
            </div>
          ) : (
            <>
              <div className="row-filters csv-filters flex" role="group" aria-label="Issue type">
                {issues.map((issue) => (
                  <button key={issue} onClick={() => filter(issue)} aria-pressed={mode === issue}>
                    {issue}
                  </button>
                ))}
              </div>
              <label className="find-issue">
                <Search />
                <input
                  inputMode="numeric"
                  type="search"
                  maxLength={6}
                  placeholder={mode === 'Missing' ? 'Find a fixture row' : 'Find a CSV row'}
                  aria-label="Find a row in these issues"
                  value={query}
                  onChange={(e) => {
                    setStart(0)
                    setQuery(e.target.value.replace(/[^0-9,]/g, ''))
                  }}
                />
              </label>
              <div className="issue-list" aria-live="polite">
                {!size ? (
                  <p>
                    No {mode.toLowerCase()} {mode === 'Repeated' ? 'rows' : 'IDs'} in this
                    selection.
                  </p>
                ) : (
                  Array.from({ length: Math.min(size - start, perPage) }, (_, j) => {
                    const i = j + start
                    if (mode === 'Missing') {
                      const item = gaps[i]!
                      return (
                        <div key={i}>
                          <span>Fixture row {format(item.position)}</span>
                          <span>Page {pad(item.page)}</span>
                        </div>
                      )
                    }
                    if (mode === 'Repeated') {
                      const item = repeated[i]!
                      return (
                        <div key={i}>
                          <span>Row {format(item.row)}</span>
                          <span>Repeats {format(item.original)}</span>
                        </div>
                      )
                    }
                    return (
                      <div key={i}>
                        <span>Row {format(unknown[i]!.row)}</span>
                        <span>Unknown ID</span>
                      </div>
                    )
                  })
                )}
              </div>
              <div className="pager flex items-center justify-between">
                <span>
                  {size
                    ? format(start + 1) +
                      '–' +
                      format(Math.min(size, start + perPage)) +
                      ' of ' +
                      format(size)
                    : '0 results'}
                </span>
                <div className="flex gap-1">
                  <button
                    aria-label="Previous issues"
                    className="icon-btn"
                    disabled={!start}
                    onClick={() => setStart(start - perPage)}
                  >
                    <ChevronLeft />
                  </button>
                  <button
                    aria-label="Next issues"
                    className="icon-btn"
                    disabled={start + perPage >= size}
                    onClick={() => setStart(start + perPage)}
                  >
                    <ChevronRight />
                  </button>
                </div>
              </div>
            </>
          )}
          <div className="report-actions">
            <CopyButton text={reportText(report)} className="btn primary" label="Copy report">
              <Copy />
              Copy report
            </CopyButton>
            <button
              className="btn secondary"
              onClick={() =>
                download(
                  '200ish-coverage.json',
                  JSON.stringify(report, null, 2),
                  'application/json',
                )
              }
            >
              <ArrowDownToLine />
              JSON
            </button>
          </div>
        </aside>
      </div>
      <p className="csv-note">
        Data rows start at 1 after the header. Missing positions refer to the fixture. Reports omit
        file names, account keys and other columns.
      </p>
    </>
  )
}

export function CheckCsv({
  sample,
  goLocal,
  sdkFile,
  connected,
}: {
  sample: string[]
  goLocal: () => void
  sdkFile: string | null
  connected: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  const [doc, setDoc] = useState<Document | null>(() =>
    sdkFile
      ? { id: 0, name: 'SDK export.csv', text: sdkFile, columns: ['pubkey'], example: true }
      : null,
  )
  const [column, setColumn] = useState(sdkFile ? 'pubkey' : '')
  const [problem, setProblem] = useState('')
  const [over, setOver] = useState(false)
  const [loading, setLoading] = useState(false)
  const revision = useRef(0)
  const result = useMemo(() => {
    if (!doc || !column) return null
    try {
      return analyzeCsv(doc.text, column)
    } catch (e) {
      return (e as Error).message
    }
  }, [doc, column])
  function reset() {
    revision.current++
    setDoc(null)
    setProblem('')
    setColumn('')
    setLoading(false)
  }
  async function open(file: File | undefined) {
    if (!file) return
    reset()
    const token = revision.current
    setLoading(true)
    try {
      if (file.size > CSV_LIMIT) throw new Error('Choose a CSV up to 3 MiB.')
      const text = await file.text()
      if (token !== revision.current) return
      const columns = csvColumns(text)
      if (!columns.length || text.includes('\0'))
        throw new Error('Choose a UTF-8 CSV with a header.')
      setDoc({ id: token, name: file.name, text, columns, example: false })
      setColumn(columns.includes('pubkey') ? 'pubkey' : '')
    } catch (e) {
      if (token === revision.current) setProblem((e as Error).message)
    } finally {
      if (token === revision.current) setLoading(false)
    }
  }
  function chooseExample() {
    reset()
    setDoc({
      id: revision.current,
      name: 'accounts.csv',
      text: toCsv(sample),
      columns: ['pubkey'],
      example: true,
    })
    setColumn('pubkey')
  }
  return (
    <main className="wrap content csv-check">
      <div className="intro flex items-center justify-between gap-4">
        <div>
          <h1>Check a CSV</h1>
          <p>
            Compare your export with 10,000 synthetic 200ish accounts. Files stay in this browser.
          </p>
        </div>
        {doc && (
          <button className="btn secondary" onClick={() => input.current?.click()}>
            <FolderOpen />
            Choose another CSV
          </button>
        )}
      </div>
      <input
        hidden
        type="file"
        accept=".csv,text/csv"
        ref={input}
        onChange={(e) => {
          void open(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {doc ? (
        <section className="surface csv-source">
          <div>
            <FileSpreadsheet />
            <span>{doc.name}</span>
          </div>
          <label>
            Account ID column{' '}
            <span className="column-select">
              <select value={column} onChange={(e) => setColumn(e.target.value)}>
                <option value="">Choose a column</option>
                {Array.from(new Set(doc.columns)).map((c) => (
                  <option value={c} key={c}>
                    {c}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
          <button className="quiet" aria-label="Remove CSV" title="Remove CSV" onClick={reset}>
            <X />
          </button>
        </section>
      ) : (
        <section className="surface csv-start">
          <button
            className={'drop-area' + (over ? ' dragging' : '')}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(true)
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(false)
              void open(e.dataTransfer.files[0])
            }}
          >
            <Upload />
            <b>{loading ? 'Reading file…' : 'Choose a CSV or drop it here'}</b>
            <span>UTF-8 · Header required · Up to 3 MiB</span>
          </button>
          <div className="csv-start-note">
            <span className="kicker">Try the current scenario</span>
            <h2>Start with the playground export</h2>
            <p>
              Read the CSV you just simulated. Locate repeated rows and see which pages lost
              accounts.
            </p>
            <button onClick={chooseExample} className="btn primary">
              Check example CSV <ArrowRight />
            </button>
          </div>
        </section>
      )}
      {(problem || typeof result === 'string') && (
        <p className="csv-error" role="alert">
          {problem || String(result)}
        </p>
      )}
      {doc && !column && (
        <p role="status" className="csv-note">
          Choose the column that contains your exported public keys.
        </p>
      )}
      {doc && result && typeof result !== 'string' && (
        <Findings key={String(doc.id) + '-' + column} analysis={result} example={doc.example} />
      )}
      <footer className="flex justify-between gap-3">
        <span>File checks cover IDs only. Use a local test to verify recovery.</span>
        <button className="quiet" onClick={goLocal}>
          {connected ? 'Back to local lab' : 'Local CLI'}
          <ArrowRight />
        </button>
      </footer>
    </main>
  )
}
