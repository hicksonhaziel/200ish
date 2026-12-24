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

## What we observed

In a local run of the full Rust CLI at `759a597`, four tests passed. Alight caught the HTTP 200 rate limit and left no file, even though the first transaction had already arrived. The valid null response produced one row and a count of one unavailable transaction.

The last two cases isolate a separate issue. Alight sent ID 1 both times. 200ish changed only the response ID.

| Reply to the signature request           | Original CLI            | Local ID check          |
| ---------------------------------------- | ----------------------- | ----------------------- |
| `{"jsonrpc":"2.0","id":1,"result":[]}`   | Exit 0, zero rows saved | Exit 0, zero rows saved |
| `{"jsonrpc":"2.0","id":999,"result":[]}` | Exit 0, zero rows saved | Exit 2, no file         |

The [original parser](https://github.com/hicksonhaziel/Alight/blob/759a597b28224508f619aacbd8022b8a33a5c39c/crates/alight-ingest/src/lib.rs#L524-L531) checked for an error or a result without matching the ID. In a separate test copy, we defined `RPC_REQUEST_ID` as the numeric ID 1, used it for the outgoing request and added this check before parsing the reply.

```rust
if body["id"].as_u64() != Some(RPC_REQUEST_ID) {
    return Err(ProbeError::Format);
}
```

All five cases passed in that copy. The change was local. The incorrect reply was synthetic, and the experiment made no live provider requests.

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
