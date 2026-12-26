import { useEffect, useState, useMemo, useRef } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDown,
  Layers,
  Braces,
  Check,
  CodeXml,
  ChevronDown,
  ChevronRight,
  Copy,
  Expand,
  FileSpreadsheet,
  Menu,
  RotateCcw,
  Terminal,
  X,
  CircleAlert,
  CheckCircle2,
  BookOpen,
} from 'lucide-react'
import { BrandIcon, Logo } from './Brand'
import { CopyButton, Modal } from './components'
import { AgentSetup } from './GettingStarted'
import { LocalSetup, install } from './LocalSetup'
import { RequestInfo } from './Inspector'
import { createView, format, GUIDE, pad, REPO, type Page, type View } from './model'
import { failurePages, PAGE_SIZE } from '../core/fixture'
import { moveInGroup } from './navigation'

const npm = 'https://www.npmjs.com/package/200ish'
const integrations = ['Developer', 'Codex', 'Claude Code', 'JSON'] as const
type Client = (typeof integrations)[number]

function Preview({
  view,
  setPage,
  clean,
  toggle,
  link,
}: {
  view: View
  setPage: (p: Page) => void
  clean: boolean
  toggle: () => void
  link: string
}) {
  const page = view.record.scenario.page
  const { steps, output } = view.record
  const [selected, select] = useState(page - 1)
  const hit = steps[selected]!
  const counts = output!
  return (
    <div className="laptop" aria-label="Interactive export preview" role="region">
      <div className="display-frame">
        <div className="display">
          <div className="demo-bar">
            <Logo />
            <span className="demo-slash">/</span>
            <span>Playground</span>
            <div className="demo-state">
              <i />
              Simulation
            </div>
            <a href={link} title="Open full playground" aria-label="Open full playground">
              <Expand />
            </a>
          </div>
          <div className="demo-inner">
            <div className="demo-heading">
              <div>
                <h2>Account export</h2>
                <span>getProgramAccountsV2</span>
              </div>
              <div className="demo-controls">
                <label>
                  Fail on
                  <select
                    value={page}
                    aria-label="Preview failure page"
                    onChange={(e) => {
                      const next = Number(e.target.value) as Page
                      select(next - 1)
                      setPage(next)
                    }}
                  >
                    {failurePages.map((n) => (
                      <option key={n} value={n}>
                        Page {n}
                      </option>
                    ))}
                  </select>
                  <ChevronDown />
                </label>
                <button className="fix-button" onClick={toggle}>
                  {clean ? <RotateCcw /> : <CheckCircle2 />}
                  {clean ? 'Undo fix' : 'Apply fix'}
                </button>
              </div>
            </div>
            <div
              className="demo-rail"
              role="group"
              aria-label="Inspect a request"
              onKeyDown={moveInGroup}
            >
              {steps.map((s, i) => (
                <button
                  key={i}
                  className={(s.code ? 'failure ' : '') + (s.page === 1 && i ? 'retry ' : '')}
                  onClick={() => select(i)}
                  tabIndex={selected === i ? 0 : -1}
                  aria-label={'Inspect request ' + (i + 1) + ', page ' + pad(s.page)}
                  aria-pressed={selected === i}
                >
                  {s.code ? <X /> : i && s.page === 1 ? <RotateCcw /> : <Check />}
                  {pad(s.page)}
                </button>
              ))}
            </div>
            <div className="compact-result" role="status">
              <span>Req {pad(selected + 1)}</span> HTTP 200
              <b className={hit.code ? 'limited' : ''}>
                {hit.code ? 'RPC ' + hit.code : '1,000 accounts'}
              </b>
            </div>
            <div className="demo-panes">
              <section className="preview-file">
                <div className="demo-file-name">
                  <FileSpreadsheet />
                  accounts.csv
                  <span className={clean ? 'pass' : ''}>
                    {clean ? <CheckCircle2 /> : <CircleAlert />}
                    {clean ? 'Verified' : 'Integrity failed'}
                  </span>
                </div>
                <div className="preview-counts" aria-live="polite">
                  {[
                    ['Total rows', counts.rows],
                    ['Unique IDs', counts.unique],
                    ['Repeated', counts.repeated],
                    ['Missing', counts.missing],
                  ].map(([label, n]) => (
                    <div key={label}>
                      <span>{label}</span>
                      <b className={clean ? 'good' : ''}>{format(Number(n))}</b>
                    </div>
                  ))}
                </div>
                <div className="preview-blocks" aria-label="Pages in the CSV">
                  {view.blocks.map((b, i) => (
                    <button
                      key={i}
                      className={b.repeated ? 'dup' : ''}
                      aria-pressed={b.request === selected + 1}
                      onClick={() => select(b.request - 1)}
                      aria-label={
                        'Page ' +
                        pad(b.page) +
                        ', CSV block ' +
                        (i + 1) +
                        ', inspect request ' +
                        b.request
                      }
                    >
                      <i />
                      {pad(b.page)}
                    </button>
                  ))}
                </div>
                <p className="preview-note">
                  {clean ? <CheckCircle2 /> : <RotateCcw />}
                  {clean
                    ? 'Restarted with an empty buffer. Every account appears once.'
                    : format(counts.repeated) +
                      ' duplicate rows pushed out the last ' +
                      format(counts.missing) +
                      ' accounts.'}
                </p>
              </section>
              <aside className="preview-inspector">
                <div>
                  <Braces />
                  Inspector <span>Req {pad(selected + 1)}</span>
                </div>
                <RequestInfo step={hit} index={selected} />
              </aside>
            </div>
          </div>
        </div>
      </div>
      <div className="laptop-base">
        <i />
      </div>
    </div>
  )
}

export function Landing() {
  const [page, setPage] = useState<Page>(3)
  const [clean, setClean] = useState(false)
  const [setup, open] = useState<Client | null>(null)
  const [menu, setMenu] = useState(false)
  const before = useMemo(() => createView({ page, policy: 'keep' }), [page])
  const view = useMemo(
    () => (clean ? createView({ page, policy: 'discard' }) : before),
    [before, clean, page],
  )
  const counts = before.record.output!
  const link = '/playground#v=1&page=' + page + '&policy=' + (clean ? 'discard' : 'keep')
  const menuToggle = useRef<HTMLButtonElement>(null)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    // A direct link can arrive before React has mounted the section.
    const id = location.hash.slice(1)
    if (id === 'integrate' || id === 'how-it-works') document.getElementById(id)?.scrollIntoView()
  }, [])
  useEffect(() => {
    if (!menu) return
    nav.current?.querySelector('a')?.focus({ preventScroll: true })
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false)
        menuToggle.current?.focus()
      }
    }
    const outside = (e: Event) => {
      if (
        e.target instanceof Node &&
        !nav.current?.contains(e.target) &&
        !menuToggle.current?.contains(e.target)
      )
        setMenu(false)
    }
    window.addEventListener('keydown', escape)
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      window.removeEventListener('keydown', escape)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [menu])
  return (
    <div className="home">
      <main>
        <section className="summit">
          <img className="range" src="/ridge.webp" alt="" fetchPriority="high" />
          <header className="site-head">
            <a className="home-brand" href="/" aria-label="200ish home">
              <Logo />
            </a>
            <nav
              ref={nav}
              id="site-navigation"
              aria-label="Main navigation"
              className={menu ? 'is-open' : ''}
              onClick={() => setMenu(false)}
            >
              <a href={link}>Playground</a>
              <a href="#how-it-works">How it works</a>
              <a href="#integrate">Integrations</a>
              <a href={GUIDE + 'playground.md'} target="_blank" rel="noreferrer">
                Docs <ArrowUpRight />
              </a>
            </nav>
            <div className="site-links">
              <a className="repo-link" href={REPO} target="_blank" rel="noreferrer">
                <BrandIcon name="GitHub" />
                GitHub <ArrowUpRight />
              </a>
              <button
                ref={menuToggle}
                aria-controls="site-navigation"
                className="home-menu"
                aria-label={menu ? 'Close navigation' : 'Open navigation'}
                aria-expanded={menu}
                onClick={() => setMenu(!menu)}
              >
                {menu ? <X /> : <Menu />}
              </button>
            </div>
          </header>
          <div className="hero-copy">
            <a className="release-link" href={npm} target="_blank" rel="noreferrer">
              <span>v0.1.0</span> Available on npm <ChevronRight />
            </a>
            <h1>
              Catch what <span>200 OK</span> hides.
            </h1>
            <p>
              Simulate Solami RPC rate limits and find missing or duplicate accounts in your
              exports. No API key required.
            </p>
            <div className="hero-actions">
              <a href={link} className="launch">
                Open playground <ArrowUpRight />
              </a>
              <CopyButton
                className="copy-install"
                text={install}
                label={'Copy install command · ' + install}
                success="Copied"
              >
                <Terminal />
                <code>{install}</code>
                <Copy />
              </CopyButton>
            </div>
          </div>
          <Preview
            view={view}
            setPage={setPage}
            clean={clean}
            link={link}
            toggle={() => setClean(!clean)}
          />
        </section>
        <section id="how-it-works" className="home-width story">
          <div>
            <span className="chapter">
              <Layers />
              Before the fix
            </span>
            <h2>
              10,000 rows.
              <br />
              Only {format(counts.unique)} accounts.
            </h2>
            <p>
              See how an export can pass a row count check and still lose data. The browser uses
              10,000 synthetic accounts.
            </p>
            <a className="text-link" href={'/playground#v=1&page=' + page + '&policy=keep'}>
              Inspect the failed run <ArrowRight />
            </a>
          </div>
          <ol>
            <li>
              <span>01</span>
              <div>
                <h3>The server returns HTTP 200</h3>
                <p>
                  Page {page} contains a{' '}
                  <a
                    href="https://solami.dev/docs/troubleshooting#rate-limits"
                    target="_blank"
                    rel="noreferrer"
                  >
                    JSON-RPC error
                  </a>
                  . The SDK stops after {format((page - 1) * PAGE_SIZE)} accounts.
                </p>
              </div>
            </li>
            <li>
              <span>02</span>
              <div>
                <h3>The exporter keeps the old rows</h3>
                <p>
                  It starts again on page one. The first {format(counts.repeated)} accounts appear
                  twice, pushing the final {format(counts.missing)} out of the capped CSV.
                </p>
              </div>
            </li>
            <li>
              <span>03</span>
              <div>
                <h3>Check the file after the fix</h3>
                <p>
                  Clear the partial rows before restarting. Compare the saved IDs with the expected
                  set to verify every account appears once.
                </p>
              </div>
            </li>
          </ol>
        </section>
        <section id="integrate" className="connect-band">
          <div className="home-width">
            <span className="chapter">
              <CodeXml />
              Integrations
            </span>
            <h2>Reproduce it in your project.</h2>
            <p>Run a test yourself or connect an agent. The fixture runs on your machine.</p>
            <div className="integration-list">
              {integrations.map((name) => (
                <button key={name} onClick={() => open(name)}>
                  {name === 'Developer' ? <Terminal /> : <BrandIcon name={name} />}
                  <strong>
                    {name === 'Developer'
                      ? 'Node.js & CLI'
                      : name === 'JSON'
                        ? 'Other MCP clients'
                        : name}
                  </strong>
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>
      <footer className="home-width site-foot">
        <a href="/" aria-label="200ish home">
          <Logo />
        </a>
        <span>Independent, open source · Apache-2.0</span>
        <a href={GUIDE + 'local.md'}>
          <BookOpen />
          Docs
        </a>
        <a href={npm}>
          npm <ArrowUpRight />
        </a>
        <a href={REPO}>
          GitHub <ArrowUpRight />
        </a>
        <a href="#top" aria-label="Back to top">
          <ArrowDown />
        </a>
      </footer>
      {setup && (
        <Modal
          title={setup === 'Developer' ? 'Run locally' : 'Connect a coding agent'}
          wide
          onClose={() => open(null)}
        >
          {setup === 'Developer' ? (
            <LocalSetup page={page} />
          ) : (
            <AgentSetup page={page} start={setup} />
          )}
        </Modal>
      )}
    </div>
  )
}
