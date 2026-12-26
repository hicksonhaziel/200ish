# Inspect a broken export

On the [200ish home page](https://200ish.vercel.app/), try **Apply fix** inside the laptop. The rate limit stays in the timeline. The missing count drops to zero because the exporter clears the old rows before the second attempt. Choose page 2, 3 or 7, then select **Open playground** to carry that scenario into the [full workspace](https://200ish.vercel.app/playground).

The simulation runs in the browser. Files stay on your device. On wider screens **Focus view** hides the sidebar. Press Escape to bring it back. The local lab and MCP server run separately on your machine.

To use the workspace offline, [download the ZIP](https://github.com/hicksonhaziel/200ish/raw/refs/heads/main/docs/200ish.zip), extract it and open `200ish.html`. The file includes the fonts, simulation and inspector. Use **Import trace** to open `before.trace.json` and `after.trace.json`, captured from the two local SDK 0.1.56 examples.

To run from source, start from the checkout with `npm ci` and `npm run dev`. Open the local address Vite prints. Every simulation runs in your browser with a fixed set of synthetic account IDs. The browser never asks for an RPC key or makes a blockchain request.

## Use this scenario in a project

- **Local CLI → Node.js test** downloads a test for your chosen page. Follow the [local test guide](local.md#download-a-test-for-your-scenario) to connect your exporter.
- **Local CLI → Local lab** starts with the command for the interactive SDK example. The **CLI** tab includes a command to start a separate fixture for your project.
- **MCP** has setup commands for Codex and Claude Code, plus JSON for other clients. Select **Choose a task** for a prompt matched to the current failure page.

## Start with Quick tour

Choose a failure page, then **Quick tour** beside the title. The tour follows the page you selected. **Follow the retry** shows both copies of one public key. Choose **Inspect rows** to see the actual pair in the table, or **See the fix** to compare the page order. **Try the fix** applies a clean restart to the simulation.

<img src="images/tour.png" width="540" alt="Quick tour shows the first repeated public key and the two row numbers">

## Follow one duplicate

1. **Read the result.** The example asks for 10,000 accounts. The CSV has 10,000 data rows, but only 8,000 unique IDs.
2. **Select the red request.** HTTP delivered a response successfully. The JSON-RPC body contains error `-32005`. The SDK stops the scan and the sample exporter chooses to restart. Toggle Request and Response to inspect the cursor. Successful response bodies abbreviate the 1,000 accounts.
3. **Select Find first repeat.** Rows 1 and 2,001 contain the same public key. In the inspector, select either source request to see the corresponding page. Request 04 delivered page 1 again.
4. **Look at Missing.** The last 2,000 expected accounts never made it into the file. The exporter had already filled its 10,000-row allowance. Missing rows use the fixture's positions because these IDs have no row in the export.
5. **Choose Discard partial rows.** The revised exporter clears its buffer before restarting. The same 13 requests now yield the complete set. Download the CSV before and after to compare the public keys yourself.

![The same public key at data rows 1 and 2,001 links to requests 01 and 04](images/row-match.png)

**File order** shows the actual CSV blocks. Each square represents ten rows. Switch to **By page** to see the ten expected pages. A striped block shows a missing page. Select it to inspect the missing IDs. A circular arrow marks a repeated page. Select it to see both copies of the first account on that page.

Hover a request or focus it with the keyboard to highlight its rows without changing the inspector. A source cell in the table opens its request or the matching row pair. Search accepts a one-based row number or a case-sensitive public key fragment and keeps the active row filter.

![The page view marks pages 1 and 2 as repeated and 9 and 10 as missing](images/by-page.png)

## See where each page went

**Compare exports** opens both restart strategies side by side for the same scan. The top cell of each pair shows the file that kept its partial rows. The bottom shows the file that cleared them. Select any pair to see the exact row positions in each file. **Inspect request** takes you back to the JSON for that page.

Expand **Retry just page 7** in the [page 7 comparison](https://200ish.vercel.app/playground#v=1&page=7&policy=keep) after choosing **Compare exports**. With direct JSON-RPC you can keep the same cursor on failure. A one-time retry uses 11 requests instead of 17. Download that strategy as a runnable Node.js test. The test includes one fixed delay for this synthetic case. Follow the provider’s current backoff guidance for real traffic.

<img src="images/restart.png" width="550" alt="Two restart strategies show the first two pages repeated and pages 9 and 10 cut off in the capped file">

Try page 7. The first six pages arrived before the fault, leaving space for only four new pages. The second copies of pages 5 and 6 are cut off, but their first copies survived. Only pages 7–10 are missing. Select **Apply clean restart** to see every ID written once.

## Check your own export

**Check CSV** reads a file created against the 200ish fixture. To see how it works before wiring up your project, choose **Check example CSV**. This serializes the current simulation and parses it like an imported file.

![The first two pages have extra rows and the last two pages are missing](images/coverage.png)

The coverage map groups matches by **expected fixture page**. In the broken example, pages 1 and 2 have 1,000 extra rows each. The striped pages 9 and 10 have no matches. Choose page 9, then enter `8240` in the row search to find a specific omission. In **Repeated**, you can enter either the first or repeated row number.

- If your file has no `pubkey` header, select the account ID column from the menu. Quoted fields, other columns, line endings and a UTF-8 BOM are supported.
- **Unexpected** counts distinct IDs outside the fixture. Repeating the same unknown ID contributes one unexpected ID and additional repeated rows.
- **Copy report** and **JSON** omit keys, headers, other column values and file names. A coverage report has no request history. Use **Import trace** for recorded runs.

The [command-line checker](local.md#check-a-csv-without-an-active-run) uses the same parser and limits. Live account lists do not match this synthetic dataset.

## Compare a fix

Open **Import trace** and choose `before.trace.json` from the download or a trace saved by the CLI. In the recorded view, choose **Compare traces** and select `after.trace.json`. The comparison uses the same rules as the CLI and MCP. It requires a matching fault page and policy. **Swap order** reverses the two columns. **Copy report** puts a Markdown table of counts and source labels on the clipboard for a pull request.

<img src="images/comparison.png" width="540" alt="Comparing the two SDK traces shows the same request and row counts, with 2,000 missing IDs restored">

**Paste JSON** accepts a trace object or the full inspection result from the CLI or MCP. For example, copy the single JSON object printed by `node dist/cli.js demo --case restart-cap --json`. Omit terminal warnings, Markdown code fences and the private endpoint from `start_run`. The viewer rejects extra fields and mismatched verdicts. Input is limited to 64 KiB and stays in the browser.

An em dash means no output was submitted. The trace records a result, so it cannot independently establish what was in the original CSV. Run the [local assertion](local.md) on that CSV to verify its contents.

## Step through the restart

Choose **Replay** to watch the scan. Choose **Pause** or select a request to freeze it. The step button beside Replay also starts at request 1 with playback paused.

| At the first failure on page 3 | What to inspect |
| --- | --- |
| Request 03 | The first 2,000 accounts are still in memory. The error adds no rows. |
| Request 04 | Page 1 arrives again. The broken exporter has 3,000 rows but only 2,000 distinct keys. |
| Request 12 | Page 9 arrives. All 10,000 file positions are already taken. |
| Request 13 | The server has sent 12,000 accounts across the two attempts. The exporter keeps the first 10,000 rows. |

Use the left and right arrow keys on a focused request to move one step. Home and End jump to the first and last requests. Escape returns to the finished file. With **Discard partial rows** active, pause at request 04 again. The buffer now contains just the new 1,000 rows.

## Change the case

**Fail on** changes the first rejected page. The server rejects that cursor once, then the example starts a second scan from the beginning. **Replay** steps through the requests at an illustrative speed. It does not measure latency.

| Rejected page | Requests | Repeated rows | Missing IDs |
| --- | ---: | ---: | ---: |
| 2 | 12 | 1,000 | 1,000 |
| 3 | 13 | 2,000 | 2,000 |
| 7 | 17 | 4,000 | 4,000 |

These counts describe the buggy capped export. At page 7, six original pages are already in the buffer. Only four pages of the new scan fit. Clearing the buffer recovers every ID for all three choices.

## Move between browser and terminal

- **Share** copies only the version, page and restart policy in the URL fragment. The recipient needs access to the same site. When opened from disk, Share copies instructions and the fragment without a local file path. It never shares a fixture endpoint or imported file.
- **Save trace** exports a compact JSON file marked as a browser simulation. **Import trace** also opens records from the [local CLI](local.md#command-line). The viewer checks the schema, request sequence and count consistency. It cannot authenticate a trace or recompute IDs from the summary.
- **Copy agent task** copies a prompt scoped to the current failure page. [Connect an MCP client](mcp.md) to exercise your project, then ask it to compare two runs.

The browser uses the same fixture and output checker as the local server. The [browser tests](../e2e/playground.spec.ts) compare the downloaded CSV byte for byte with the file produced by the SDK example.

## On a phone

Select a request or a row to bring its inspector into view. Use **Back to rows** to return to the file. **Discard partial rows** is beside the timeline so you can try the fix without scrolling through the table. [See the recovered export on a phone](images/phone.png).

## Rebuild the download

Run `npm run kit`. This builds the CLI and static site, inlines assets and third-party notices into `web-dist/200ish.html`, runs both SDK examples locally and saves the HTML and JSON records in `docs/200ish.zip`. The normal web build stays in `web-dist/index.html`.

Run `npx playwright install chromium` once and `npm run screenshots` to refresh the images in this guide. The capture script uses a local preview of the production build and the SDK traces in the ZIP.
