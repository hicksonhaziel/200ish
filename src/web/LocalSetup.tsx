import { useState } from 'react'
import { ArrowUpRight, Download, FileCode2, FlaskConical, Terminal } from 'lucide-react'
import { Snippet } from './components'
import { GUIDE, download, type Page } from './model'
import testFile from '../../examples/rpc/export.test.mjs?raw'
import { moveInGroup } from './navigation'

const methods = ['Node.js test', 'Local lab', 'CLI'] as const
const icons = [FileCode2, FlaskConical, Terminal] as const
export const install = 'npm install -D 200ish@0.1.0'
export const sdk = 'npx --yes -p 200ish@0.1.0 -p solami@0.1.56 200ish'

export function TestDownload({ page }: { page: Page }) {
  const file = testFile.replace('const faultPage = 7', 'const faultPage = ' + page)
  const name = '200ish-page-' + page + '.test.mjs'
  return (
    <>
      <div className="test-download">
        <FileCode2 />
        <code>{name}</code>
        <button className="btn primary" onClick={() => download(name, file, 'text/javascript')}>
          <Download />
          Download test
        </button>
      </div>
      <Snippet label="Copy test command" text={'node --test ' + name} />
    </>
  )
}

export function LocalSetup({ page }: { page: Page }) {
  const [method, setMethod] = useState(0)
  return (
    <>
      <div
        className="setup-switch platform"
        role="group"
        aria-label="Developer setup"
        onKeyDown={moveInGroup}
      >
        {methods.map((title, i) => {
          const Icon = icons[i]!
          return (
            <button key={title} aria-pressed={method === i} onClick={() => setMethod(i)}>
              <Icon />
              {title}
            </button>
          )
        })}
      </div>
      <div className="setup-step" key={method}>
        {method === 0 ? (
          <>
            <h3>Run a regression test for page {page}</h3>
            <p>In a Node.js 22.13+ project, install the test helper. No SDK or API key required.</p>
            <Snippet label="Copy npm install" text={install} />
            <p>
              Save the test in your project root. It retries only page {page} with the same cursor,
              then checks the CSV it writes. This saves {page - 1}{' '}
              {page === 2 ? 'request' : 'requests'} compared with a full restart.
            </p>
            <TestDownload page={page} />
            <div className="expected-results">
              <span className="kicker">Expected result</span>
              <div>
                <b>11 requests</b>→<b>10,000 unique</b>→<b>0 missing</b>
              </div>
            </div>
            <p className="fine">
              To test your own code, replace <code>writeAccounts</code> with your exporter. Keep the
              file check and use the local URL.
            </p>
          </>
        ) : method === 1 ? (
          <>
            <h3>Open the local lab</h3>
            <p>
              Run the Solami SDK against a loopback server. Use Node.js 22.13+ and npm. The first
              run downloads both packages.
            </p>
            <Snippet label="Copy lab command" text={sdk + ' lab'} />
            <p>
              Open the address printed in your terminal. Choose <b>SDK example</b> to compare
              retries or <b>My project</b> to watch your exporter. Press Ctrl+C to stop.
            </p>
          </>
        ) : (
          <>
            <h3>Compare two retries</h3>
            <p>Run the SDK example in your terminal with Node.js 22.13+ and npm.</p>
            <Snippet label="Copy demo command" text={sdk + ' demo --page ' + page} />
            <h3>Test your own client</h3>
            <Snippet
              label="Copy server command"
              text={'npx --yes 200ish@0.1.0 serve --page ' + page + ' --trace run.trace.json'}
            />
            <p>
              Use the printed URL as <code>ISH_RPC_URL</code> in your test. Submit the exported IDs,
              then open <b>Import trace</b> to inspect the run.
            </p>
          </>
        )}
      </div>
      <a href={GUIDE + 'local.md'} target="_blank" rel="noreferrer" className="quiet">
        Local testing guide <ArrowUpRight />
      </a>
    </>
  )
}
