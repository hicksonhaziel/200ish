# <img width="187" alt="200ish" src="https://raw.githubusercontent.com/hicksonhaziel/200ish/main/docs/images/wordmark.svg">

**Your CSV has 10,000 rows. Why are 2,000 accounts missing?**

200ish tests what happens to a Solami account export when a page fails mid-scan. Follow the retry in your browser, then run the same failure against your own code and check the IDs in the file it wrote.

[**Open the playground**](https://200ish.vercel.app/playground)　·　[Offline kit](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip)　·　[Local lab](#run-the-local-lab)　·　[Project test](docs/local.md#install-the-helper-in-another-project)　·　[MCP](docs/mcp.md)

[![Try a rate limit on page three in the interactive laptop preview](https://raw.githubusercontent.com/hicksonhaziel/200ish/main/docs/images/home.jpg)](https://200ish.vercel.app/)

## Start with your own test

Choose a failure page in the [playground](https://200ish.vercel.app/playground), then **Local CLI → Download test**. Save the file in the root of a Node.js 22.13+ project. With the default page 3, run these commands.

```sh
npm install -D 200ish@0.2.0
node --test 200ish-page-3.test.mjs
```

The test starts a loopback fixture, retries a failed cursor once and checks the public keys read back from disk. Expect 11 requests and 10,000 distinct IDs. Replace `writeAccounts` with your exporter to test your own code. [Integration guide →](docs/local.md#download-a-test-for-your-scenario)

## Connect Codex

Run this in a terminal with Node.js 22.13+, npm and the Codex CLI on Linux or macOS.

```sh
npx --yes 200ish@0.2.0 setup codex
```

The [npm package](https://www.npmjs.com/package/200ish) installs a local server under `~/.200ish`, checks six tools and runs the Solami SDK example before registering `twohundredish`. Existing registrations are preserved.

Open a fresh Codex chat and try this.

> Use twohundredish to run the page 3 example. Show me the first duplicate and explain why both exports have 10,000 rows.

Expect **2,000 missing accounts** before the fix and **10,000 unique accounts** afterwards. This example uses synthetic accounts. To check your own code, [connect an exporter test](docs/local.md#plug-in-your-code).

[Verify or disconnect Codex](docs/mcp.md#one-command-setup)

## Connect Claude Code

Run this once to make the local server available across projects.

```sh
claude mcp add --scope user twohundredish -- npx --yes -p 200ish@0.2.0 -p solami@0.1.56 200ish mcp
```

Check with `claude mcp get twohundredish`, start a fresh session and try the same page 3 prompt. [Other MCP clients and removal instructions →](docs/mcp.md#claude-code-and-other-clients)

[![The inspector shows HTTP 200 with RPC error -32005. Two pink blocks mark 2,000 repeated rows in the CSV.](https://raw.githubusercontent.com/hicksonhaziel/200ish/main/docs/images/playground.png)](docs/playground.md)

## Follow one account

Open the [live playground](https://200ish.vercel.app/playground) or extract the [offline kit](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip) and open **200ish.html**. The downloaded kit works offline without installation or keys. Start with **Quick tour** to see how a full CSV can still be missing accounts.

1. **Select the red 03.** The server replied HTTP 200. The JSON inside says `Rate limited`. The SDK stops after 2,000 accounts.
2. **Find first repeat.** The sample exporter restarts at page one and keeps its old rows. The very same public key appears in rows **1** and **2,001**.
3. **Compare exports.** The file has a 10,000-row cap. The repeated rows pushed pages nine and ten out of the file.
4. **Discard partial rows.** The same 13 requests now produce 10,000 distinct IDs.

[![Two copies of a public key link to requests 01 and 04](https://raw.githubusercontent.com/hicksonhaziel/200ish/main/docs/images/row-match.png)](docs/playground.md#follow-one-duplicate)

Try **By page** to see gaps, or pause **Replay** and step through the second attempt. The kit also includes two traces recorded with the real SDK. [Walk through a trace comparison →](docs/playground.md#compare-a-fix)

## Run the local lab

Use Node.js 22.13+ and npm. Run this command from any folder.

```sh
npx --yes -p 200ish@0.2.0 -p solami@0.1.56 200ish lab
```

Open the address printed in the terminal. Choose **Run example**, **Try a clean restart**, then **Compare runs**. Node runs Solami SDK 0.1.56 against a temporary loopback RPC. **Inspect CSV** opens the exact file produced by the example. Under **My project**, start a fixture and paste **Copy test command** into a second terminal. The command uses the example installed with 200ish. Ctrl+C closes the lab.

[![Local lab with test settings, the export verdict and requests arranged by page](https://raw.githubusercontent.com/hicksonhaziel/200ish/main/docs/images/lab.png)](docs/local.md#run-the-local-lab)

| Recovery after a fault on page 7 | Requests | CSV rows | Distinct IDs | Missing |
| --- | ---: | ---: | ---: | ---: |
| Keep partial rows and cap the file | 17 | 10,000 | 6,000 | 4,000 |
| Clear partial rows and restart | 17 | 10,000 | 10,000 | 0 |
| Retry the failed cursor with a plain HTTP client | 11 | 10,000 | 10,000 | 0 |

Use **My project** to [compare the two passing strategies](docs/local.md#watch-your-own-test) or attach a test from another terminal.

## Test your exporter

```sh
npm install --save-dev 200ish@0.2.0
```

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

Choose **MCP → Choose a task** in the playground for a prompt matched to your scenario. To check a source build after installing dependencies, run the following command.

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

To run the lab from source, use the following commands.

```sh
git clone https://github.com/hicksonhaziel/200ish.git
cd 200ish
npm ci
npm start
```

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

Copyright 2026 Haze (@hicksonbuilds). 200ish is licensed under [Apache-2.0](LICENSE). See [NOTICE](NOTICE) for attribution. Bundled code and fonts retain their respective licenses. The Codex, Claude Code and MCP marks come from [Lobe Icons](https://github.com/lobehub/lobe-icons) under the [MIT license](src/web/marks/LICENSE). The GitHub mark comes from [Simple Icons](https://simpleicons.org/).
