# <img width="187" alt="200ish" src="docs/images/wordmark.svg">

**Your CSV has 10,000 rows. Why are 2,000 accounts missing?**

200ish tests what happens to a Solami account export when a page fails mid-scan. Follow the retry in your browser, then run the same failure against your own code and check the IDs in the file it wrote.

[**Open the playground**](https://hicksonhaziel.github.io/200ish/)　·　[Offline kit](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip)　·　[Local lab](#run-the-local-lab)　·　[Project test](docs/local.md#install-the-helper-in-another-project)　·　[MCP](docs/mcp.md)

[![The inspector shows HTTP 200 with RPC error -32005. Two orange blocks mark 2,000 repeated rows in the CSV.](docs/images/playground.png)](docs/playground.md)

## Follow one account

Open the [live playground](https://hicksonhaziel.github.io/200ish/) or extract the [offline kit](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip) and open **200ish.html**. No install, keys or internet connection needed. Start with **Quick tour** to see how a full CSV can still be missing accounts.

1. **Select the red 03.** The server replied HTTP 200. The JSON inside says `Rate limited`. The SDK stops after 2,000 accounts.
2. **Find first repeat.** The sample exporter restarts at page one and keeps its old rows. The very same public key appears in rows **1** and **2,001**.
3. **Compare exports.** The file has a 10,000-row cap. The repeated rows pushed pages nine and ten out of the file.
4. **Discard partial rows.** The same 13 requests now produce 10,000 distinct IDs.

[![Two copies of a public key link to requests 01 and 04](docs/images/row-match.png)](docs/playground.md#follow-one-duplicate)

Try **By page** to see gaps, or pause **Replay** and step through the second attempt. The kit also includes two traces recorded with the real SDK. [Walk through a trace comparison →](docs/playground.md#compare-a-fix)

## Connect Codex

Using the 0.1.0 release candidate? From the folder containing the [packed archive](docs/mcp.md#one-command-setup), run one command with Node.js 22.13+, npm and the Codex CLI on Linux or macOS.

```sh
npx --yes ./200ish-0.1.0.tgz setup codex
```

Setup installs an isolated copy under `~/.200ish`, checks all six tools and the SDK example, then registers `twohundredish`. It preserves any existing registration. Try this in a fresh Codex chat.

> Use twohundredish to run the page 3 example. Show me the first duplicate and explain how both exports reached 10,000 rows.

[Build from source, verify or disconnect →](docs/mcp.md#connect)

## Run the local lab

Use Node.js 22.13 or newer.

```sh
git clone https://github.com/hicksonhaziel/200ish.git
cd 200ish
npm ci
npm start
```

Open the address printed in the terminal. Choose **Run example**, **Try a clean restart**, then **Compare runs**. Node runs Solami SDK 0.1.56 against a temporary loopback RPC. **Inspect CSV** opens the exact file produced by the example. Ctrl+C closes the lab.

[![Local lab with test settings, the export verdict and requests arranged by page](docs/images/lab.png)](docs/local.md#run-the-local-lab)

| Recovery after a fault on page 7 | Requests | CSV rows | Distinct IDs | Missing |
| --- | ---: | ---: | ---: | ---: |
| Keep partial rows and cap the file | 17 | 10,000 | 6,000 | 4,000 |
| Clear partial rows and restart | 17 | 10,000 | 10,000 | 0 |
| Retry the failed cursor with a plain HTTP client | 11 | 10,000 | 10,000 | 0 |

Use **My project** to [compare the two passing strategies](docs/local.md#watch-your-own-test) or attach a test from another terminal.

## Test your exporter

Copy the [SDK regression test](examples/export/export.test.mjs) or the [plain HTTP version](examples/rpc/export.test.mjs). Point your test client at the temporary URL, write the actual file and submit the keys read back from it.

```ts
import { readFile } from 'node:fs/promises'
import { openCase, parseAccountCsv } from '200ish'

const run = await openCase({ page: 3, fault: 'once' })
try {
  // Replace this call with your project's writer.
  await writeMyExport({ rpcUrl: run.rpcUrl, token: 'local-only' })
  const csv = await readFile('accounts.csv', 'utf8')
  await run.assertOutput(parseAccountCsv(csv, 'pubkey'))
} finally {
  await run.close()
}
```

A passing run must reach the configured fault, reach the last page and export every expected ID exactly once. No submitted output means **unverified**, even if the server sent every page. [Install the local helper and adapt a test →](docs/local.md#install-the-helper-in-another-project)

## Test a real Rust client

A [wallet history test with Alight](examples/alight/README.md#what-we-observed) caught a real validation gap. A reply with the wrong request ID produced a successful capture with zero rows. The same test rejected the reply after a local patch. All five cases used scripted HTTPS responses.

## Terminal and coding agents

After `npm run build`, use the CLI directly or register the local stdio server in an MCP client.

```sh
node dist/cli.js demo
node dist/cli.js demo --case discard --assert --json
node dist/cli.js check accounts.csv --column pubkey
```

[CLI options and exit codes](docs/local.md#command-line) · [Check CSV in the browser](docs/playground.md#check-your-own-export)

Choose **MCP** in the playground for setup commands and a task matched to your scenario. From a checkout with dependencies installed, run this first.

```sh
npm run mcp:check
```

This starts a temporary server and checks six tools and the SDK example. [Connect Codex, Claude Code or a JSON client →](docs/mcp.md#connect)

- **SDK example** compares the two included exporters without touching your project.
- **Saved trace** lets an agent review a file from **Save trace** with `review_trace`. Add a second trace to compare a fix after both test sessions have ended.
- **My exporter** checks IDs from your application’s output using a fresh local fixture.

> Call run_example for page 3. Explain why the two files have the same length. Show the first repeated row and the count of missing IDs.

For a project audit, choose [`audit_export`](docs/mcp.md#prompts-and-resources) or **Copy agent task** in the playground. The host runs your test. The server provides the fixture, checks the output and exposes a portable trace. Paste the structured result of `inspect_run` into **Import trace → Paste JSON** to explore it in the browser.

## What runs where

[Solami documents](https://solami.dev/docs/troubleshooting#rate-limits) a rate limit inside HTTP 200. The broken retry belongs to the example application. 200ish is independent. Its playground uses a fixed set of synthetic accounts and one [paginated RPC method](https://solami.dev/docs/rpc#getprogramaccountsv2). It never forwards traffic to a chain. Live account files will not match this fixture.

The playground simulates the scan in memory. The lab and CLI use real loopback HTTP. Reports omit credentials, endpoint URLs and public keys. Keep the temporary URL for a running project test private. [Architecture and trust boundaries →](docs/architecture.md)

## Development

```sh
npm run dev                 # Browser simulation with hot reload
npm test                    # Node, SDK, CLI, MCP and example tests
npx playwright install chromium
npm run check               # Formatting, types, build, Node and browser tests
npm run test:package        # Build and test the tarball in a temporary project
npm run kit                 # Rebuild the offline ZIP and both SDK traces
npm run screenshots         # Capture the built UI for these guides
```

The SDK can emit a Node `punycode` deprecation warning on stderr. See the [dependency notes](docs/local.md#dependency-notes) for the pinned version and scoped override.

## License

Copyright 2026 Haze (@hicksonbuilds). 200ish is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for attribution. Bundled third-party code and fonts retain their respective licenses.
