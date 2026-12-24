# Test Alight’s wallet history command

Can a wallet history file say “zero transactions” when the client should have stopped?

This example launches [Alight’s Rust CLI](https://github.com/hicksonhaziel/Alight/tree/759a597b28224508f619aacbd8022b8a33a5c39c) against 200ish on loopback. It checks the requests, process exit, command summary and the actual file on disk. It never runs a sender, starts the daemon or contacts a live RPC.

## Run it

Tested on Linux with Node 22, OpenSSL 3 and Alight’s pinned Rust toolchain. Follow Alight’s [build prerequisites](https://github.com/hicksonhaziel/Alight/blob/759a597b28224508f619aacbd8022b8a33a5c39c/docs/quickstart.md). Use a trusted checkout. The runner executes its compiled binary.

From the 200ish root, use an existing sibling checkout or clone one with `git clone https://github.com/hicksonhaziel/Alight.git ../Alight`. The first Rust build can take several minutes.

```sh
npm ci
npm run build:cli
(
  cd ../Alight &&
  cargo build --locked -p alight -p alight-ingest --features reqwest/rustls-tls-native-roots
)
node examples/alight/run.mjs ../Alight
```

The feature enables the test process to trust a temporary certificate through `SSL_CERT_FILE`. HTTPS verification stays on. The runner expects `target/debug/alight`, uses an empty working directory with no inherited settings and passes only the certificate path and `SOLAMI_RPC_URL`. Temporary certificates and captures are removed on exit. No system trust settings change.

Append `--json` for request histories and outcomes. A failed expectation exits 1. On revision `759a597`, **the last test should go red**. The expected behavior stays fixed so the same command can verify a correction.

| Reply from 200ish                                  | Expected Alight behavior                            |
| -------------------------------------------------- | --------------------------------------------------- |
| Both lookups succeed                               | Save two rows with the requested signatures         |
| HTTP 200 with RPC error −32005 after the first row | Reject the capture and leave no file                |
| The second lookup returns a valid null             | Save one row and report one unavailable transaction |
| Empty list for the requested ID                    | Save an empty capture                               |
| Same list tagged with a different ID               | Reject the response and leave no file               |

The last pair changes a single field. [JSON-RPC correlates replies by ID](https://www.jsonrpc.org/specification#response_object). The incorrect ID is deliberately injected by the test. It says nothing about how often a provider might return one. Even strict matching cannot distinguish unrelated replies that reuse the same ID.

## How it works

[run.mjs](run.mjs) starts with Alight’s sanitized transaction fixture and makes a synthetic second record so the failure occurs after one row. It scripts a network identity check, the signature list and up to two transaction reads. Here is the last test in isolation, using the same setup variables as the runner.

```js
const run = await openReadScript([genesis, { ...list, result: [], responseId: 999 }], tls)
try {
  // Run the actual CLI with SOLAMI_RPC_URL set to run.rpcUrl.
  // Check the exit status and whether capture.json exists.
  run.assertComplete()
} finally {
  await run.close()
}
```

For your own program, replace the read sequence, command and file assertions. Keep the two checks separate. Did the client make the expected calls? Did it produce a trustworthy result? [Read script API](../../docs/local.md#script-other-rpc-reads)
