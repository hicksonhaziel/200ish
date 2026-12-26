import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, FileJson, RotateCcw, X } from 'lucide-react'
import { agentTask, exampleTask, reviewTask } from '../core/agent'
import { createView, format, GUIDE, pad, REPO, shorten, type Page } from './model'
import { sdk } from './LocalSetup'
import { BrandIcon } from './Brand'
import { Snippet } from './components'
import { moveInGroup } from './navigation'

const clients = ['Codex', 'Claude Code', 'JSON'] as const
const mcp = sdk + ' mcp'
const register = 'claude mcp add --scope user twohundredish -- '
const quick = {
  'Claude Code': register + mcp,
  JSON: JSON.stringify(
    { mcpServers: { twohundredish: { command: 'npx', args: mcp.split(' ').slice(1) } } },
    null,
    2,
  ),
}
const setups = {
  Codex: 'npx --yes 200ish@0.1.0 setup codex',
  'Claude Code': register + 'node "$PWD/dist/cli.js" mcp',
  JSON: JSON.stringify(
    {
      mcpServers: {
        twohundredish: { command: 'node', args: ['/absolute/path/to/200ish/dist/cli.js', 'mcp'] },
      },
    },
    null,
    2,
  ),
}

export function AgentSetup({
  page,
  start = 'Codex',
}: {
  page: Page
  start?: (typeof clients)[number]
}) {
  const [client, setClient] = useState<(typeof clients)[number]>(start)
  const [tab, setTab] = useState(0)
  const [task, setTask] = useState(0)
  const [source, setSource] = useState(false)
  const missing = useMemo(() => createView({ page, policy: 'keep' }).record.output!.missing, [page])
  const [installed, setInstalled] = useState(false)
  const prompts = [exampleTask(page), reviewTask(), agentTask(page)]
  return (
    <>
      <div
        className="segment onboarding-tabs"
        role="group"
        aria-label="Agent setup"
        onKeyDown={moveInGroup}
      >
        {['1. Connect', '2. Try it'].map((title, i) => (
          <button key={title} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {title}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <div className="setup-step">
          <div
            className="setup-switch platform"
            role="group"
            aria-label="MCP client"
            onKeyDown={moveInGroup}
          >
            {clients.map((c) => (
              <button key={c} aria-pressed={client === c} onClick={() => setClient(c)}>
                <BrandIcon name={c} />
                {c}
              </button>
            ))}
          </div>
          {client === 'Codex' ? (
            <>
              <h3>Connect Codex in one command</h3>
              <p>
                Run this in a terminal with Node.js 22.13+, npm and the Codex CLI on macOS or Linux.
              </p>
              <Snippet key={client} label="Copy Codex command" text={setups.Codex} />
              <p className="fine">
                Installs locally in <code>~/.200ish</code> and checks the Solami SDK before
                registering <code>twohundredish</code>. Existing settings stay intact.
              </p>
              <div className="expected-results">
                <span className="kicker">Expected result · SDK example</span>
                <div>
                  <b>6 tools</b>
                  <span>→</span>
                  <b>{format(missing)} missing</b>
                  <span>→</span>
                  <b>10,000 unique</b>
                </div>
              </div>
              <p>Open a fresh Codex chat, then choose a task to try.</p>
            </>
          ) : !source ? (
            <>
              <h3>
                {client === 'Claude Code'
                  ? 'Connect Claude Code in one command'
                  : 'Add a local MCP server'}
              </h3>
              <p>
                {client === 'Claude Code'
                  ? 'Run in a terminal with Claude Code, Node.js 22.13+ and npm. This adds 200ish to your user settings for all projects.'
                  : 'Merge this entry into your client’s MCP settings. Make sure your client can run npx with Node.js 22.13+.'}
              </p>
              <Snippet
                key={client}
                scrollable={client === 'JSON'}
                label={client === 'Claude Code' ? 'Copy Claude Code command' : 'Copy MCP JSON'}
                text={quick[client]}
              />
              <p className="fine">
                The first launch downloads 200ish and the Solami SDK from npm. The server runs on
                your machine.
              </p>
              {client === 'Claude Code' ? (
                <>
                  <p>Check the connection, then start a new Claude Code session.</p>
                  <Snippet label="Copy connection check" text="claude mcp get twohundredish" />
                </>
              ) : (
                <p>
                  Restart your client. Look for six tools under <code>twohundredish</code>.
                </p>
              )}
              <button className="quiet" onClick={() => setSource(true)}>
                Build from source <ArrowRight />
              </button>
            </>
          ) : (
            <>
              <button className="quiet" onClick={() => setSource(false)}>
                <ArrowLeft /> Use npm
              </button>
              <h3>Build the local server</h3>
              <div
                className="setup-switch"
                role="group"
                aria-label="Checkout"
                onKeyDown={moveInGroup}
              >
                <button aria-pressed={!installed} onClick={() => setInstalled(false)}>
                  Fresh install
                </button>
                <button aria-pressed={installed} onClick={() => setInstalled(true)}>
                  Already cloned
                </button>
              </div>
              <Snippet
                key={String(installed)}
                label="Copy setup commands"
                text={
                  (installed ? '' : 'git clone ' + REPO + '.git &&\ncd 200ish &&\n') +
                  'npm ci && npm run mcp:check'
                }
              />
              <p className="fine">
                Use Node.js 22.13+ in a POSIX shell{installed ? ' from the 200ish root' : ''}. Keep
                this checkout in place.
              </p>
              <p>
                {client === 'JSON'
                  ? 'Merge this entry into your MCP settings and replace the sample path with your absolute path.'
                  : 'From the 200ish root, register the server for your user account.'}
              </p>
              <Snippet
                scrollable
                key={client}
                label="Copy client configuration"
                text={setups[client]}
              />
              <p className="fine">
                Reload your client and look for <code>twohundredish</code> in the list of MCP
                servers.
              </p>
            </>
          )}
        </div>
      ) : (
        <div className="setup-step">
          <h3>Give your agent a task</h3>
          <div
            className="setup-switch"
            role="group"
            aria-label="Agent task"
            onKeyDown={moveInGroup}
          >
            {['SDK example', 'Saved trace', 'My exporter'].map((name, i) => (
              <button key={name} aria-pressed={task === i} onClick={() => setTask(i)}>
                {name}
              </button>
            ))}
          </div>
          <p>
            {task === 0
              ? 'Start here. The agent compares two built-in exporters with a rate limit on page ' +
                page +
                '.'
              : task === 1
                ? 'Attach the JSON from Save trace. The agent can compare two traces even after the local server has closed.'
                : 'Your test must use the temporary URL and submit IDs from the finished file. Keep the test and MCP on the same machine.'}
          </p>
          <Snippet
            scrollable
            key={task}
            label={['Copy example prompt', 'Copy review prompt', 'Copy project prompt'][task]!}
            text={prompts[task]!}
          />
          {task === 2 && (
            <a
              className="quiet"
              href={GUIDE + 'local.md#plug-in-your-code'}
              target="_blank"
              rel="noreferrer"
            >
              Adapt a project test <ArrowUpRight />
            </a>
          )}
        </div>
      )}
      <div className="guide-actions">
        {tab === 0 ? (
          <a href={GUIDE + 'mcp.md'} className="quiet" target="_blank" rel="noreferrer">
            MCP guide <ArrowUpRight />
          </a>
        ) : (
          <button className="quiet" onClick={() => setTab(tab - 1)}>
            <ArrowLeft />
            Back
          </button>
        )}
        {tab === 0 ? (
          <button className="btn primary" onClick={() => setTab(tab + 1)}>
            Choose a task
            <ArrowRight />
          </button>
        ) : (
          <a
            href={GUIDE + 'mcp.md#troubleshooting'}
            className="quiet"
            target="_blank"
            rel="noreferrer"
          >
            Troubleshooting <ArrowUpRight />
          </a>
        )}
      </div>
    </>
  )
}

export function Walkthrough({
  page,
  showRepeat,
  apply,
}: {
  page: Page
  showRepeat: () => void
  apply: () => void
}) {
  const [step, setStep] = useState(0)
  const broken = useMemo(() => createView({ page, policy: 'keep' }), [page])
  const output = broken.record.output!
  const repeat = output.firstRepeat!.repeat
  const headings = [
    'HTTP 200 can carry an error',
    'A restart copied the first rows twice',
    'Clear the partial rows on restart',
  ]
  const explanations = [
    'The exporter asks for 10,000 accounts in pages of 1,000. Page ' +
      page +
      ' arrives with HTTP 200, but the JSON says “Rate limited”. The SDK stops.',
    'The app starts again at page 1 and keeps ' +
      format(repeat - 1) +
      ' old rows. The CSV stops at 10,000 rows, so ' +
      format(output.missing) +
      ' accounts never make it into the file.',
    'The same requests can produce a complete file. Clear the old rows before starting again, then check that every account appears exactly once.',
  ]
  return (
    <>
      <div className="tour-progress" role="group" aria-label="Tour steps" onKeyDown={moveInGroup}>
        {['The error', 'The retry', 'The fix'].map((name, i) => (
          <button key={name} aria-pressed={step === i} onClick={() => setStep(i)}>
            {pad(i + 1)} · {name}
          </button>
        ))}
      </div>
      <div className="tour-art">
        {step === 0 ? (
          <div className="tour-envelope">
            <div>
              <FileJson />
              Page {pad(page)}
              <span>
                <Check />
                HTTP 200 OK
              </span>
            </div>
            <code>
              <X />
              −32005 &nbsp; Rate limited
            </code>
          </div>
        ) : step === 1 ? (
          <div className="tour-pair">
            {[1, repeat].map((n) => (
              <div key={n}>
                <span>Row {format(n)}</span>
                <code>{shorten(broken.ids[n - 1]!, 6)}</code>
              </div>
            ))}
            <b>
              <RotateCcw />
              Same public key
            </b>
          </div>
        ) : (
          <div className="tour-pages">
            <span>Keep old rows · {format(output.unique)} unique IDs</span>
            <div>
              {broken.blocks.map((b, i) => (
                <code key={i} className={b.repeated ? 'twice' : ''}>
                  {pad(b.page)}
                </code>
              ))}
            </div>
            <span>Clear old rows · 10,000 unique IDs</span>
            <div>
              {Array.from({ length: 10 }, (_, i) => (
                <code key={i}>{pad(i + 1)}</code>
              ))}
            </div>
          </div>
        )}
      </div>
      <div className="tour-copy" aria-live="polite">
        <h3>{headings[step]}</h3>
        <p>{explanations[step]}</p>
      </div>
      <div className="guide-actions">
        {step === 0 ? (
          <a
            className="quiet"
            href="https://solami.dev/docs/troubleshooting#rate-limits"
            target="_blank"
            rel="noreferrer"
          >
            Solami docs <ArrowUpRight />
          </a>
        ) : step === 1 ? (
          <button className="quiet" onClick={showRepeat}>
            Inspect rows
          </button>
        ) : (
          <button className="quiet" onClick={() => setStep(1)}>
            <ArrowLeft />
            Back
          </button>
        )}
        <button className="btn primary" onClick={() => (step === 2 ? apply() : setStep(step + 1))}>
          {['Follow the retry', 'See the fix', 'Try the fix'][step]}
          <ArrowRight />
        </button>
      </div>
    </>
  )
}
