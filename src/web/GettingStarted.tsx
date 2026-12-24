import { useMemo, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, FileJson, RotateCcw, X } from 'lucide-react'
import { agentTask, exampleTask, reviewTask } from '../core/agent'
import { createView, format, GUIDE, pad, REPO, shorten, type Page } from './model'
import { Snippet } from './components'
import { moveInGroup } from './navigation'

const clients = ['Codex', 'Claude Code', 'JSON'] as const
const setups = {
  Codex: 'codex mcp add twohundredish -- node "$PWD/dist/cli.js" mcp',
  'Claude Code': 'claude mcp add --scope user twohundredish -- node "$PWD/dist/cli.js" mcp',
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

export function AgentSetup({ page }: { page: Page }) {
  const [client, setClient] = useState<(typeof clients)[number]>('Codex')
  const [tab, setTab] = useState(0)
  const [task, setTask] = useState(0)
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
        {['1. Build', '2. Connect', '3. Try it'].map((title, i) => (
          <button key={title} aria-pressed={tab === i} onClick={() => setTab(i)}>
            {title}
          </button>
        ))}
      </div>
      {tab === 0 ? (
        <div className="setup-step">
          <h3>Check the server on your machine</h3>
          <p>
            Your agent starts 200ish locally over MCP. First, run a test with the Solami SDK. No
            wallet, API key or live RPC required.
          </p>
          <div className="setup-switch" role="group" aria-label="Checkout" onKeyDown={moveInGroup}>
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
            Use Node.js 22.13+ in a POSIX shell{installed ? ' from the 200ish root' : ''}. The check
            starts a temporary server without changing your editor.
          </p>
          <div className="expected-results">
            <span className="kicker">Expected output · SDK example</span>
            <div>
              <b>6 tools</b>
              <span>→</span>
              <b>2,000 missing</b>
              <span>→</span>
              <b>10,000 unique</b>
            </div>
          </div>
        </div>
      ) : tab === 1 ? (
        <div className="setup-step">
          <h3>Choose your client</h3>
          <div
            className="setup-switch"
            role="group"
            aria-label="MCP client"
            onKeyDown={moveInGroup}
          >
            {clients.map((c) => (
              <button key={c} aria-pressed={client === c} onClick={() => setClient(c)}>
                {c}
              </button>
            ))}
          </div>
          <p>
            {client === 'JSON'
              ? 'For clients that use mcpServers, replace the sample path with your absolute path. Merge this entry with any existing servers.'
              : 'From the 200ish root, register the server for your user account. Keep this checkout in place.'}
          </p>
          <Snippet
            scrollable
            key={client}
            label="Copy client configuration"
            text={setups[client]}
          />
          <p className="fine">
            {client === 'JSON' ? (
              'Reload your client and look for twohundredish in the list of MCP tools.'
            ) : (
              <>
                Start a fresh agent session. Use{' '}
                <code>{client === 'Codex' ? 'codex' : 'claude'} mcp get twohundredish</code> to
                check the saved command.
              </>
            )}
          </p>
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
        {tab < 2 ? (
          <button className="btn primary" onClick={() => setTab(tab + 1)}>
            {tab === 0 ? 'Connect client' : 'Choose a task'}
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
