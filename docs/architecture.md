# How the test works

A successful page fetch tells us what the fixture served. Only a check of the finished export tells us what survived the retry. 200ish records those two observations separately.

```text
                       ┌── request history ────────────────────┐
Solami SDK ── HTTP ───▶│ 127.0.0.1 · getProgramAccountsV2      │
     │                 │ remembers page, visit, RPC error code │
     ▼                 └─────────────────────────────┬─────────┘
exporter                                             │
     │                                               ▼
     └── final CSV ──▶ public keys ──▶ identity check + history ──▶ verdict
```

## One fixture, two execution paths

- The [fixture](../src/core/fixture.ts) generates 10,000 distinct IDs. A cursor points to the last ID on the preceding page. A client must earn each cursor by requesting the page that issued it. Requests to a page share a visit count for the entire run. A restart does not reset a one-time fault.
- The [browser simulation](../src/core/simulate.ts) uses these rules in memory and retains the source request for each group of rows. [Replay](../src/core/replay.ts) reconstructs the buffer at each step. Simulated request times are illustrative.
- The [local server](../src/node/server.ts) accepts the SDK's HTTP calls. The [example runner](../src/node/example.ts) drives the installed SDK, parses the resulting file and submits its IDs. An exception before the file is finished leaves the run unverified. The CLI, local lab, MCP example and offline kit use the same runner.

The [web tests](../e2e/playground.spec.ts) check the simulated CSV against the SDK example byte for byte. This is a local compatibility check. No part of the suite makes a request to a production RPC.

## Ordered reads in a project test

For other read paths, [openReadScript](../src/node/script.ts) matches a short list of methods and exact parameters on a separate loopback endpoint. The client receives the scripted result, a mismatched ID or a rate limit. The [Alight example](../examples/alight/README.md) uses temporary TLS credentials, checks the request history, then reads the CLI’s saved capture. Only the example runner executes the trusted local binary. The playground, lab and MCP server cannot launch it.

## Data boundaries

| Component | What it can see | What leaves it |
| --- | --- | --- |
| Check CSV | A file selected by the user | Counts, page coverage and row numbers when the user exports a report |
| Fixture | RPC envelopes and the final ID list submitted by a test | Page visits, error codes and aggregate findings |
| Read script | Test steps and the client’s RPC calls | Method names, synthetic request and response IDs, and error codes for the calling test |
| Local lab | The last two runs, the latest built-in example CSV and an active project URL | In-memory state for its own browser page. The project URL is available only while the fixture is listening |
| MCP | Fixtures created in that stdio session | A private URL on start, then structured evidence without keys |
| Saved trace | Scenario, visits and optional output summary | A portable record that anyone can edit |

The [lab controller](../src/node/lab.ts) and the fixture listen on separate ephemeral loopback ports. The controller requires its own origin and session header. It allows only four [actions](../src/core/lab.ts) and cannot execute a command or read an arbitrary path. A project test runs in a separate process under the developer's control. Stop, expiry, submission and shutdown revoke the fixture. Do not use a shared or untrusted machine for private runs.

## What the evidence proves

[Assessment](../src/core/report.ts) requires the fault when configured, a terminal page and exactly one copy of each expected ID. A set in a different order can pass. A valid file without a request history establishes only coverage. A valid trace establishes only that its fields and transitions are consistent. For a regression test, parse the exact artifact your application produced and assert that result against a fresh fixture.

## Web distribution

[Vercel](https://200ish.vercel.app/) builds the static site with `npm run build:web` and serves `web-dist`. The root loads the interactive introduction. The [playground](https://200ish.vercel.app/playground) route loads the workspace. Shared runs store the version, page and retry policy in the URL fragment. The old GitHub Pages address serves only a redirect, preserving links embedded in the first npm release. If the destination changes, update [the redirect](../scripts/legacy-pages/index.html) and run the **Redirect legacy playground links** workflow after verifying the new deployment.

The website does not host the fixture, MCP server or local lab. The offline HTML, ZIP and packaged lab enter the workspace directly and use embedded fonts and icons. Run `npm run kit` after changing the workspace. Run `npm run screenshots` to refresh the guides and the social preview before rebuilding the site.
