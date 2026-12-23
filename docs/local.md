# Test an exporter on your machine

The fixture implements one read, [Solami getProgramAccountsV2](https://solami.dev/docs/rpc#getprogramaccountsv2). It listens on an ephemeral IPv4 loopback port. The URL includes a random run path. Keep that URL local, and use a fresh run for every assertion.

## Start with a passing regression test

From the checkout, after `npm ci` and `npm run build`, run this pair.

```sh
node --test examples/export/export.test.mjs
ISH_DEMO_BUG=1 node --test examples/export/export.test.mjs
```

The second command intentionally fails. It restarts the SDK iterator after the first rate limit, keeps the old results and trims the CSV to 10,000 rows. The test reports rows 1 and 2,001 as the first matching pair. Data row numbers start at 1, after the CSV header.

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

## What a verdict means

- **Passed** requires the terminal page, the configured failure when enabled, and every expected ID exactly once. Reordering is recorded separately and is allowed.
- **Failed** means a submitted output or its request history failed those conditions. `assertOutput` throws an `OutputError` carrying the trace. Use `submitOutput` to inspect the trace without throwing on a failed verdict.
- **Unverified** means no output was submitted. Use `run.inspect()` to see the trace at any point. Seeing the last page alone proves nothing about the file.

The helper receives an array of strings from your parser. It cannot tell whether your test supplied the real output. Check the same artifact users would download. Only use synthetic test data. If your export promises stable ordering, assert `record.output.inOrder` separately.

## Boundaries

Choose page 2, 3 or 7 and fault `once`, `always` or `none`. The cursor determines when the scenario fires. A first request has no cursor or a null one. Use the pagination key received from the preceding page. A null key in the response marks the end. Other programs, filters, encodings, page sizes, methods and batches are unsupported. The endpoint never forwards requests.

Each case allows 32 fixture reads, one final submission of up to 20,000 IDs (3 MiB body limit), and ten minutes of inactivity. It rejects browser origins and authorization headers. Close in-process runs in a finally block. Use a second run to retry an assertion. For persistent faults, assert that your exporter stops within its retry budget and does not publish a partial file.

The SDK throws a generic RPC error for this case. The example's one retry after 100 ms and exact message check are limited to the controlled fixture. Use application-specific budgets and backoff when dealing with a real provider.
