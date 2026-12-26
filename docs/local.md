# Test an exporter on your machine

The account fixture implements one read, [Solami getProgramAccountsV2](https://solami.dev/docs/rpc#getprogramaccountsv2). It listens on an ephemeral IPv4 loopback port. The URL includes a random run path. Keep that URL local, and use a fresh run for every assertion.

## Download a test for your scenario

Open the [playground](https://200ish.vercel.app/playground), set **Fail on** to page 2, 3 or 7 and choose **Local CLI → Download test**. Save it in your project. For page 3, use Node.js 22.13+ and run the following commands from that directory with `ISH_RPC_URL` unset.

```sh
npm install -D 200ish@0.1.0
node --test 200ish-page-3.test.mjs
```

<img src="images/local-setup.png" width="540" alt="Run locally with a test for the selected page, an npm command and expected counts">

The test makes ten successful reads and retries one synthetic rate limit on the same cursor. It checks the saved file, verifies page order and deletes its temporary files. This is the [direct JSON-RPC example](../examples/rpc/export.test.mjs). It works without the SDK.

To try your exporter, replace `writeAccounts` with a call that uses the supplied local URL and writes the CSV at the supplied path. Adapt the parser for your column name. If your exporter does a clean restart, update the expected request order to match that policy. Keep the file assertion. [See the fixture contract](#plug-in-your-code).

## Run the local lab

For the packaged version, use Node.js 22.13+ and npm.

```sh
npx --yes -p 200ish@0.1.0 -p solami@0.1.56 200ish lab
```

The published 0.1.0 lab uses the original interface. To get the workspace shown below, build the current version from source. From a fresh checkout run `npm ci` and `npm start`. Open the loopback address printed in the terminal. If you have already run `npm run build`, start the same lab with `node dist/cli.js lab`.

![Local lab showing 13 SDK requests and the two duplicate pages in a capped export](images/lab.png)

1. Choose **Run example**. This starts a real Solami SDK client in Node against the local fixture. The first request for page 3 receives a rate limit. The client restarts, keeping the partial results.
2. In **Request history**, the columns are page numbers and each button is a request number. Select request 04 to see the second visit to page 1. **Inspect CSV** opens the exact SDK file in [Check CSV](playground.md#check-your-own-export).
3. Return to **Local lab**, choose **Try a clean restart** and **Compare runs**. The two exports used the same requests. The second contains the missing 2,000 IDs.
4. Try **Rate limit every visit** to hit the retry limit. No finished file means **Unverified**. Use **No fault (control)** to check the normal case.

### Watch your own test

Select **My project** and **Start local fixture**. In a separate terminal on the same computer, use **Copy test command** to run the included test from the checkout. To run your own test, use **Copy ISH_RPC_URL** to prefix your command in a POSIX shell. Your test must read this environment variable, use the dummy token and [submit the output](#plug-in-your-code). You can also [submit an existing CSV](#two-terminals) after the exporter has run against this fixture.

For a request-count comparison, choose page 7 and use **SDK restart** for the first test. Start a new fixture with the same settings. Select **HTTP cursor retry** and run its command. **Compare runs** shows two passing outputs with different histories. The second client retries page 7 directly, saving six requests.

The lab never executes a project command. The private URL is included in the copied command, so keep it out of shared logs, screenshots and source control. The lab stores just the latest two run summaries and the latest built-in CSV in memory. Save a trace to keep a record. A project file stays with your process. Close the server with Ctrl+C. Closing the browser tab alone leaves the terminal running.

## Start with a passing regression test

From the checkout, after `npm ci` and `npm run build`, run this pair.

```sh
node --test examples/export/export.test.mjs
ISH_DEMO_BUG=1 node --test examples/export/export.test.mjs
```

The second command intentionally fails. It restarts the SDK iterator after the first rate limit, keeps the old results and trims the CSV to 10,000 rows. The test reports rows 1 and 2,001 as the first matching pair. Data row numbers start at 1, after the CSV header.

## Install the helper in another project

Install the test helper in the project that writes the export. Registering the MCP server and adding a test dependency are separate steps.

```sh
npm install --save-dev 200ish@0.1.0
```

For a local build, run `npm ci` and `npm pack` in the checkout, then use `npm install --save-dev /path/to/200ish/200ish-0.1.0.tgz` in your project.

The package exposes ES modules and TypeScript declarations. In a test, create an isolated run with `openCase()` or join a run started by the CLI, lab or MCP using `attachCase(process.env.ISH_RPC_URL)`. This example uses the CSV your application actually saved.

```ts
import { readFile } from 'node:fs/promises'
import { attachCase, openCase, parseAccountCsv } from '200ish'

const url = process.env.ISH_RPC_URL
const run = url ? attachCase(url) : await openCase()
try {
  await writeMyExport({ rpcUrl: run.rpcUrl, token: 'local-only' })
  const csv = await readFile('accounts.csv', 'utf8')
  await run.assertOutput(parseAccountCsv(csv, 'pubkey'))
} finally {
  if ('close' in run) await run.close()
}
```

Replace `writeMyExport` with your writer. For a complete client you can run immediately, copy the [plain HTTP test](../examples/rpc/export.test.mjs). It uses Node’s built-in fetch, writes and reopens a temporary CSV, and retries just the rejected cursor. On page 7 it makes **11 requests** instead of the 17 made by a full restart. Neither strategy needs a live RPC.

The helper, CSV checker, fixture server and trace commands work without installing the Solami SDK. The SDK example, lab, demo and MCP `run_example` use the optional `solami@0.1.56` peer. The checkout installs it through `npm ci`. If your project uses a different SDK, use the CLI from the checkout and point your project test at the temporary endpoint.

## Plug in your code

Copy [the regression test](../examples/export/export.test.mjs). Replace the example exporter and parser. Set your client's base URL in the test only. The [reference exporter](../src/node/exporter.ts) configures the real SDK like this.

```ts
import { builder } from 'solami'
import { openCase, PROGRAM } from '200ish'

const run = await openCase({ page: 3, fault: 'once' })
try {
  const client = await builder()
    .withRpc('local-only')
    .rpcBase(run.rpcUrl)
    .wsBase(run.rpcUrl.replace('http:', 'ws:'))
    .build()

  // Your exporter should create a fresh iterator for each new scan.
  const scan = () => client.rpc().getProgramAccountsV2(PROGRAM, {
    filters: [{ dataSize: 165 }],
    limit: 1_000,
    encoding: 'base64',
  })
  const csv = await yourExporter(scan)
  await run.assertOutput(parseYourCsv(csv).map(row => row.pubkey))
} finally {
  await run.close()
}
```

The test exercises pagination and identity. The account data contains zero-filled placeholders. No WebSocket is opened. The SDK appends a token parameter, for which this fixture accepts only `local-only`. Never use a real key.

## Script other RPC reads

Use `openReadScript` in a Node test for a client that makes a known sequence of reads. The [Alight example](../examples/alight/README.md) launches a Rust process over local HTTPS and checks a saved wallet history file.

```js
import { openReadScript } from '200ish'

const slot = { method: 'getSlot', params: [{ commitment: 'finalized' }] }
const run = await openReadScript([
  { ...slot, rateLimit: true },
  { ...slot, result: 123 },
])
try {
  // Pass the temporary URL to the code under test. Assert its return value too.
  const value = await readSlotWithOneRetry(run.rpcUrl)
  run.assertComplete()
  if (value !== 123) throw new Error('Unexpected slot')
} finally {
  await run.close()
}
```

Each step matches the exact method and JSON parameters in order. Supply a JSON `result`, including null, or `rateLimit: true` for HTTP 200 with error −32005. Add `responseId` to a result to test a mismatched reply. By default the server echoes the request ID.

The helper accepts 1–32 steps for methods starting with `get` followed by a capital letter. It accepts single JSON-RPC 2.0 POST requests with array parameters and an integer or string ID. Use synthetic request IDs. The server rejects browser origins, credentials in standard authorization or API key headers, and requests larger than 8 KiB. It listens on IPv4 loopback for up to ten minutes. Pass `{ key, cert }` as the second argument for HTTPS with test-only PEM buffers.

`run.inspect()` returns method names, request and response IDs, and error codes. `run.assertComplete()` checks that every step ran without unexpected calls. Call it after the client finishes. Your test owns the output assertions. These histories are separate from the account playground, CSV verifier and MCP traces.

## What a verdict means

- **Passed** requires the terminal page, the configured failure when enabled, and every expected ID exactly once. Reordering is recorded separately and is allowed.
- **Failed** means a submitted output or its request history failed those conditions. `assertOutput` throws an `OutputError` carrying the trace. Use `submitOutput` to inspect the trace without throwing on a failed verdict.
- **Unverified** means no output was submitted. Use `run.inspect()` to see the trace at any point. Seeing the last page alone proves nothing about the file.

The helper receives an array of strings from your parser. It cannot tell whether your test supplied the real output. Check the same artifact users would download. Only use synthetic test data. If your export promises stable ordering, assert `record.output.inOrder` separately.

## Boundaries

Choose page 2, 3 or 7 and fault `once`, `always` or `none`. The cursor determines when the scenario fires. A first request has no cursor or a null one. Use the pagination key received from the preceding page. A null key in the response marks the end. Other programs, filters, encodings, page sizes, methods and batches are unsupported. The endpoint never forwards requests.

Each case allows 32 fixture reads, one final submission of up to 20,000 IDs (3 MiB body limit), and ten minutes of inactivity. It rejects browser origins and authorization headers. Close in-process runs in a finally block. Use a second run to retry an assertion. For persistent faults, assert that your exporter stops within its retry budget and does not publish a partial file.

The SDK throws a generic RPC error for this case. The example's one retry after 100 ms and exact message check are limited to the controlled fixture. Use application-specific budgets and backoff when dealing with a real provider.

## Command line

Build once with `npm run build`. The commands below use the resulting local CLI. There is no need to install a global executable.

| Task | Command |
| --- | --- |
| Start the browser lab | `node dist/cli.js lab` |
| Compare two SDK runs | `node dist/cli.js demo` |
| Keep the corrupt file and its trace | `node dist/cli.js demo --case restart-cap --trace bad.trace.json --csv bad.csv` |
| Run a clean restart in CI | `node dist/cli.js demo --case discard --assert --json` |
| Exercise the retry limit | `node dist/cli.js demo --case discard --fault always` |
| Check a standalone file | `node dist/cli.js check bad.csv --json` |
| Check a named column | `node dist/cli.js check my-export.csv --column address` |
| Inspect a recorded result offline | `node dist/cli.js inspect bad.trace.json` |
| Compare two saved runs | `node dist/cli.js compare bad.trace.json fixed.trace.json --assert` |
| Start an independent run | `node dist/cli.js serve --page 7 --trace test.trace.json` |

`demo` also accepts `--case append` to keep all rows after restarting and `--case stop` to let the SDK stop at the first error. Pick one case to save a trace or a CSV. Files are created exclusively, so an existing path will produce an error. No CSV is written if the scan never completes. An SDK dependency may print a Node punycode deprecation warning on stderr.

### Review a fix

Run both versions against the same fault page and policy. Save each run to a different trace file. `compare` rejects mismatched scenarios and tells you whether page visits and error codes matched. `--json` includes a source label for each record. With `compare --assert`, only the **second** result must pass. A failed or unverified second trace returns exit code 1.

Both `inspect` and `compare` accept a plain trace or a single inspection result with its matching verdict. The same documents work in **Import trace → Paste JSON**. A two-run comparison summary lacks the individual request histories required for import.

The command validates the structure and compares recorded counts. Traces have no account lists. Check the export at test time with `assertOutput` or `verify` to establish the counts.

### Check a CSV without an active run

The `check` command reads the file locally. It compares IDs with the synthetic **200ish fixture**, so use a file produced against that fixture. The report contains totals, counts for each expected page and the first mismatches. It omits file names, account IDs and all other columns. A complete set exits 0, an incomplete or duplicated set exits 1 and a malformed file exits 2. This check cannot establish what requests were made.

Both `check` and `verify` accept UTF-8, comma-delimited CSV with a header, quoted fields and optional BOM. The default column is `pubkey`. Supply `--column address` or another exact header to check a different column. A blank ID, an ambiguous header or an inconsistent column count is an error. The limits are 3 MiB, 64 columns, 20,000 data rows and 128 characters per ID. Complex exports can use the [test helper](#plug-in-your-code) with a project-specific parser.

### Two terminals

Start `serve` in the first terminal. Copy the printed URL into a single command in a second terminal on the same machine.

```sh
ISH_RPC_URL='<printed URL>' node --test examples/export/export.test.mjs
```

The example attaches to that run and submits the finished output. The server exits after receiving the IDs. For an application with no helper, point its test client at the printed URL. Then submit its **own** CSV with the following command, using the same URL.

```sh
ISH_RPC_URL='<printed URL>' node dist/cli.js verify accounts.csv
```

The CLI submits only the selected column to the temporary endpoint. Press Ctrl+C to finish a run without an output. It will be marked unverified.

### Automation and privacy

With `--json`, a single demo, inspection or verification prints one JSON object on stdout. The comparison prints two summaries. A server prints one ready event containing its **temporary, private** loopback URL, then a second line with its result. Keep that ready event out of shared logs. Use `--trace` for portable records, which contain only scenario metadata, page visits, error codes, output counts and row numbers.

`serve` and `verify` exit 0 for passed, 1 for failed or unverified, and 2 for command errors. `demo` and `inspect` are informational unless `--assert` is supplied. With that flag every selected result must pass. The default comparison intentionally includes a failed example.

### Dependency notes

The lockfile pins Solami 0.1.56. Its web3.js 1.99.0 dependency uses the browser client from `jayson`. This checkout overrides just that dependency to 5.1.0 to remove the older `stream-json` dependency. A [compatibility test](../test/dependency.test.mjs) checks successful replies and errors with a local fetch stub. Revisit this override when upgrading the SDK. [npm applies overrides from the project root](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#overrides). A separate project that already installs this SDK should audit its own dependency tree. To reproduce the tested setup, merge this entry into that project's root package.json and regenerate its lockfile.

```json
{
  "overrides": {
    "@solana/web3.js@1.99.0": { "jayson": "5.1.0" }
  }
}
```

Run `npm run test:package` in the 200ish checkout to build the archive, install it in a temporary project and exercise both the SDK-free test and the pinned SDK setup.
