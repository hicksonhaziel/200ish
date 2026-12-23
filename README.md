# 200ish

**The CSV has 10,000 rows. Why are 2,000 accounts missing?**

[Download the offline playground](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip) · [Test your exporter](docs/local.md) · [Connect a coding agent](docs/mcp.md)

200ish reproduces an interrupted Solami account scan and checks the public keys that actually made it into the export. It runs with deterministic synthetic data and needs no RPC credentials.

[![200ish shows a rate limit inside HTTP 200 and highlights the two repeated pages in accounts.csv](docs/images/playground.png)](docs/playground.md)

A retry can successfully fetch all ten pages and still produce a corrupt CSV. If an exporter keeps the first two pages, restarts from the beginning, and takes the first 10,000 rows, the first 2,000 accounts appear twice. The final 2,000 vanish.

```text
Requests       1  2  3×  ↻  1  2  3  4  5  6  7  8  9 10
Kept pages                  1  2  1  2  3  4  5  6  7  8
Clean restart               1  2  3  4  5  6  7  8  9 10
```

## Open the playground

[Download the ZIP](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip), extract it and open `200ish.html` in your browser. Two recorded traces from the local Solami SDK example are included.

For development, run the commands below and open the address Vite prints. Click **Find first repeat** to connect two rows to their source requests. Choose [**Compare exports**](docs/playground.md#see-where-each-page-went) to see which pages were cut off and **Discard partial rows** to write all 10,000 IDs once. [Read the walkthrough](docs/playground.md) or [check a local CSV](docs/playground.md#check-your-own-export) to find missing accounts by page and repeated keys by row.

```sh
git clone https://github.com/hicksonhaziel/200ish.git
cd 200ish
npm ci
npm run dev
```

## Run the local lab

With Node.js 22.13 or newer, run `npm start` in the checkout and open the printed address. Choose **Run example** to exercise the real Solami SDK, then **Try a clean restart** to compare both files. Select **My project** to watch your own test run in another terminal. [See the local lab guide](docs/local.md#run-the-local-lab).

## Run the SDK demo

Use Node.js 22.13 or newer.

```sh
npm run demo
npm test
```

The demo compares two real SDK runs against local fixtures. To save the failed run, use `node dist/cli.js demo --case restart-cap --trace broken.trace.json`. The [CLI guide](docs/local.md#command-line) covers a separate exporter process, CSV verification and exit codes.

To check a CSV your exporter wrote against the fixture, run `node dist/cli.js check accounts.csv`. Use `--column address` if your keys live in a different column. [See the supported file formats](docs/local.md#check-a-csv-without-an-active-run).

The core tests cover transient and persistent failures, reordered IDs, same-length substitutions, and invalid traces. A run with no submitted output stays **unverified**, even if the server returned the last page.

[Solami documents](https://solami.dev/docs/troubleshooting#rate-limits) a rate limit returned as an error inside HTTP 200. The retry policies here are examples of application behavior. This independent project simulates the [paginated RPC method](https://solami.dev/docs/rpc#getprogramaccountsv2) locally.

## Try your own exporter

You can [install the test helper](docs/local.md#install-the-helper-in-another-project) without the Solami SDK. The [local fixture](docs/local.md) accepts real HTTP requests from the Solami SDK. Start with the [example regression test](examples/export/export.test.mjs), then replace its CSV writer and parser with yours.

```sh
node --test examples/export/export.test.mjs
# Intentional failure. The count is right but the IDs are wrong.
ISH_DEMO_BUG=1 node --test examples/export/export.test.mjs
```

## For coding agents

[Connect via MCP](docs/mcp.md) and ask the agent to reproduce the problem, inspect the export and compare a fresh run after the fix.

```sh
codex mcp add twohundredish -- node "$PWD/dist/cli.js" mcp
```

Try `run_example` first. Clients that support [prompts and resources](docs/mcp.md#prompts-and-resources) can request `audit_export` and open the resulting trace in the playground. To test your project, use `start_run`, run the [attached test](examples/export/export.test.mjs) in the host, then call `inspect_run` and `compare_runs`. Call `close_run` when you're done.
