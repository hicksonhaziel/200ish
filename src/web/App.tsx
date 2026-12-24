import { useEffect, useMemo, useState } from 'react'
import {
  ArrowUpRight,
  Bot,
  ChevronDown,
  CircleHelp,
  Compass,
  Terminal,
  Cable,
  FileDown,
  Link2,
  Pause,
  StepForward,
  Play,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react'
import { failurePages, METHOD, PAGE_SIZE } from '../core/fixture'
import type { Trace } from '../core/report'
import { Header, CopyButton, type Panel } from './components'
import { Lab } from './Lab'
import { hasLab } from './labClient'
import { CheckCsv } from './CheckCsv'
import { Recovery, ExportComparison } from './Recovery'
import { Timeline } from './Timeline'
import { Inspector } from './Inspector'
import { ExportFile } from './ExportFile'
import { Panels, Recorded } from './Panels'
import {
  agentTask,
  createView,
  download,
  format,
  GUIDE,
  initial,
  readLink,
  shareLink,
  type Page,
  type Selection,
  type Settings,
} from './model'

function failedRequest(page: Page): Selection {
  return { kind: 'request', index: page - 1 }
}

export function App() {
  const [settings, setSettings] = useState(readLink)
  const { page, policy } = settings
  const clean = policy === 'discard'
  const view = useMemo(() => createView(settings), [settings])
  const [preview, peek] = useState<number[]>([])
  const [selection, setSelection] = useState<Selection>(() => failedRequest(page))
  const [comparing, setComparing] = useState(false)
  const [panel, setPanel] = useState<Panel>(null)
  const [mode, setMode] = useState<'playground' | 'lab' | 'file'>(() =>
    hasLab && (!location.hash || location.hash === '#lab') ? 'lab' : 'playground',
  )
  const [sdkFile, setSdkFile] = useState<string | null>(null)
  const [record, setRecord] = useState<Trace | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const [revision, setRevision] = useState(0)
  const [firstPair, setFirstPair] = useState(false)
  const playing = cursor !== null
  const { steps, output } = view.record
  const status = output!
  const highlight =
    selection.kind === 'request'
      ? [selection.index]
      : selection.kind === 'row'
        ? [selection.index, view.pairs.get(selection.index)]
            .filter((i): i is number => i !== undefined)
            .map((i) => view.blocks[Math.floor(i / PAGE_SIZE)]!.request - 1)
        : selection.kind === 'missing'
          ? [
              steps.findIndex(
                (s) => s.page === Math.floor(selection.index / PAGE_SIZE) + 1 && !s.code,
              ),
            ]
          : []

  function goLab() {
    setRecord(null)
    setMode('lab')
    setSdkFile(null)
    finish()
    history.replaceState(null, '', '#lab')
    window.scrollTo(0, 0)
  }
  function checkFile(csv: string | null) {
    setMode('file')
    setRecord(null)
    setSdkFile(csv)
    finish()
    window.scrollTo(0, 0)
  }
  function toggleRecovery() {
    setComparing(false)
    choose({ ...settings, policy: clean ? 'keep' : 'discard' })
    if (matchMedia('(max-width: 850px)').matches)
      requestAnimationFrame(() => {
        document.getElementById('export')?.scrollIntoView({ block: 'nearest' })
      })
  }
  function choose(next: Settings, first = false) {
    peek([])
    setComparing(false)
    setMode('playground')
    setSdkFile(null)
    setRecord(null)
    setPaused(false)
    setCursor(null)
    setSettings(next)
    setRevision((i) => i + 1)
    setFirstPair(first)
    setSelection(
      first ? { kind: 'row', index: (next.page - 1) * PAGE_SIZE } : failedRequest(next.page),
    )
    history.replaceState(null, '', shareLink(next))
  }
  function select(next: Selection) {
    peek([])
    setSelection(next)
    if (window.matchMedia('(max-width: 850px)').matches) {
      requestAnimationFrame(() =>
        document.getElementById('inspector')?.scrollIntoView({ block: 'start' }),
      )
    }
  }

  useEffect(() => {
    const onHashChange = () => (hasLab && location.hash === '#lab' ? goLab() : choose(readLink()))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  function finish() {
    setPaused(false)
    setCursor(null)
    setSelection(failedRequest(page))
  }
  function seek(request: number, pause = true) {
    peek([])
    if (!playing) {
      setRevision((i) => i + 1)
      setFirstPair(false)
    }
    setPaused(pause)
    setCursor(request)
    setSelection({ kind: 'request', index: request - 1 })
  }
  function replay() {
    if (!playing) seek(1, false)
    else if (paused && cursor === steps.length) finish()
    else setPaused(!paused)
  }
  useEffect(() => {
    if (cursor === null || paused) return
    const done = cursor >= steps.length
    const timer = setTimeout(
      () => {
        setCursor(done ? null : cursor + 1)
        setSelection(done ? failedRequest(page) : { kind: 'request', index: cursor })
      },
      cursor === page ? 1400 : done ? 660 : 415,
    )
    return () => clearTimeout(timer)
  }, [cursor, steps, page, paused])
  useEffect(() => {
    if (!playing || panel) return
    function stop(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setCursor(null)
        setPaused(false)
        setSelection(failedRequest(page))
        document.querySelector<HTMLButtonElement>('.replay')?.focus()
      }
    }
    window.addEventListener('keydown', stop)
    return () => window.removeEventListener('keydown', stop)
  }, [playing, panel, page])
  function open(v: Panel) {
    setPanel(v)
    if (playing) setPaused(true)
  }
  const result = clean
    ? 'All 10,000 expected IDs appear exactly once.'
    : format(status.repeated) +
      ' repeated rows and ' +
      format(status.missing) +
      ' missing accounts.'
  return (
    <>
      <Header
        open={open}
        reset={() => choose(initial)}
        back={() => choose(settings)}
        mode={record ? 'record' : mode}
        lab={hasLab ? goLab : null}
        check={() => {
          if (mode !== 'file' || record) checkFile(null)
        }}
      />
      {record ? (
        <Recorded key={revision} record={record} onBack={() => choose(settings)} />
      ) : mode === 'file' ? (
        <CheckCsv
          sample={view.ids}
          goLocal={hasLab ? goLab : () => open('local')}
          sdkFile={sdkFile}
          connected={hasLab}
        />
      ) : mode === 'lab' ? (
        <Lab inspect={checkFile} />
      ) : (
        <main className="wrap content">
          <div className="intro flex items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-3 title-row">
                <h1>Account export</h1>
                <button
                  className="tour-trigger"
                  onClick={() => open('help')}
                  aria-label="Quick tour"
                  title="How it works"
                >
                  <Compass />
                  Quick tour
                </button>
              </div>
              <p>
                Solami RPC <span className="slash">/</span> <code>{METHOD}</code>
                <span className="source-tag">Simulation</span>
              </p>
            </div>
            <div className="run-controls flex items-center gap-2">
              <label className="select-control">
                <SlidersHorizontal />
                <span>Fail on</span>
                <select
                  aria-label="Fail on page"
                  value={page}
                  onChange={(e) => choose({ page: Number(e.target.value) as Page, policy })}
                >
                  {failurePages.map((p) => (
                    <option key={p} value={p}>
                      Page {p}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </label>
              <div className="replay-controls">
                <button className="btn primary replay" onClick={replay}>
                  {playing && !paused ? (
                    <>
                      <Pause fill="currentColor" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play fill="currentColor" />
                      {playing ? (cursor === steps.length ? 'Finish' : 'Resume') : 'Replay'}
                    </>
                  )}
                </button>
                <button
                  className="step-button"
                  title="Step through requests"
                  aria-label="Step through requests"
                  disabled={cursor === steps.length}
                  onClick={() => seek((cursor ?? 0) + 1)}
                >
                  <StepForward />
                </button>
              </div>
              <CopyButton
                className="btn secondary share"
                text={
                  location.protocol === 'file:' || hasLab
                    ? '200ish · Open 200ish.html and append this fragment to the address bar\n' +
                      '#' +
                      shareLink(settings).split('#')[1]
                    : shareLink(settings)
                }
                label={
                  location.protocol === 'file:' || hasLab
                    ? 'Share offline scenario'
                    : 'Share scenario link'
                }
                success="Copied"
              >
                <Link2 />
                <span>Share</span>
              </CopyButton>
            </div>
          </div>
          <div className="sr-only" role="status">
            {playing
              ? paused
                ? 'Paused at request ' + cursor
                : 'Replaying the account scan'
              : result}
          </div>
          <Timeline
            steps={steps}
            highlight={highlight}
            preview={preview}
            peek={peek}
            cursor={cursor}
            onSelect={(index) => (playing ? seek(index + 1) : select({ kind: 'request', index }))}
            frame={cursor ? view.frames[cursor - 1]! : null}
            paused={paused}
            seek={seek}
            finish={finish}
          >
            {!playing && (
              <Recovery
                view={view}
                policy={policy}
                toggle={toggleRecovery}
                compare={() => setComparing(true)}
              />
            )}
          </Timeline>
          {comparing && (
            <ExportComparison
              view={view}
              policy={policy}
              toggle={toggleRecovery}
              close={() => setComparing(false)}
              inspect={(index) => {
                setComparing(false)
                select({ kind: 'request', index })
              }}
            />
          )}
          <div className="workspace">
            <ExportFile
              view={view}
              selected={highlight}
              preview={preview}
              peek={peek}
              selection={selection}
              select={select}
              cursor={cursor}
              clean={clean}
              firstPair={firstPair}
              paused={paused}
              key={revision}
            />
            <Inspector
              view={view}
              policy={policy}
              selection={selection}
              select={select}
              toggle={toggleRecovery}
              playing={playing}
            />
          </div>
          <div className="bottom-row flex items-center justify-between gap-3">
            <div className="sim-note">
              <span className="dot" />
              Simulated in browser <span>·</span> 10,000 synthetic accounts
            </div>
            <div className="flex items-center gap-4">
              <button
                className="quiet"
                disabled={playing}
                onClick={() =>
                  download(
                    '200ish-page-' + page + '.trace.json',
                    JSON.stringify({ ...view.record, source: 'browser' }, null, 2),
                    'application/json',
                  )
                }
              >
                <FileDown />
                Save trace
              </button>
              <CopyButton className="quiet" label="Copy agent task" text={agentTask(page)}>
                <Bot />
                Copy agent task
              </CopyButton>
            </div>
          </div>
          <section className="handoff" aria-label="Test your code">
            <div>
              <h2>Try this failure in your project</h2>
              <p>Run the real SDK or give your agent a test for page {page}. No API key needed.</p>
            </div>
            <div>
              <button className="btn secondary" onClick={hasLab ? goLab : () => open('local')}>
                <Terminal />
                {hasLab ? 'Open lab' : 'Run locally'}
              </button>
              <button className="btn primary" onClick={() => open('mcp')}>
                <Cable />
                Connect agent
              </button>
            </div>
          </section>
          <footer className="flex items-center justify-between gap-3">
            <button className="quiet" onClick={() => open('help')}>
              <CircleHelp />
              How it works
            </button>
            <button className="quiet" onClick={() => choose(initial)}>
              <RotateCcw />
              Reset
            </button>
            <a className="quiet" target="_blank" rel="noreferrer" href={GUIDE + 'local.md'}>
              Documentation <ArrowUpRight />
            </a>
          </footer>
        </main>
      )}
      <Panels
        panel={panel}
        onClose={() => setPanel(null)}
        settings={settings}
        onLoad={(trace) => {
          setSdkFile(null)
          setRecord(trace)
          setRevision((i) => i + 1)
          window.scrollTo(0, 0)
          setPanel(null)
        }}
        apply={() => {
          choose({ page, policy: 'discard' })
          setPanel(null)
          requestAnimationFrame(() =>
            document.querySelector('.timeline')?.scrollIntoView({ block: 'nearest' }),
          )
        }}
        showRepeat={() => {
          choose({ page, policy: 'keep' }, true)
          requestAnimationFrame(() =>
            document.getElementById('export')?.scrollIntoView({ block: 'nearest' }),
          )
          setPanel(null)
        }}
      />
    </>
  )
}
