# Give your agent a repeatable failure

200ish runs as a local [MCP stdio server](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports). Your agent can start a fixture, run your project test using its existing host permissions, and compare the evidence from two runs. No Solami account, model API key, or hosted MCP endpoint is needed by 200ish.

## One-command setup

Use Node.js 22.13+, npm and the Codex CLI on Linux or macOS. Verify that `codex mcp list` works. Run this in your terminal.

```sh
npx --yes 200ish@0.2.0 setup codex
```

The command creates a dedicated directory under `~/.200ish`. It installs the server dependencies and Solami 0.1.56 with npm lifecycle scripts disabled. This needs registry access once. It starts the server over stdio, verifies six tools and runs the example. Only then does it call `codex mcp add` with absolute paths to Node and the installed CLI. Future chats can start the server independently of the npm cache or checkout. Setup never needs an RPC key.

**Verify.** Run `codex mcp get twohundredish`, open a fresh Codex chat and [try the page 3 example](#first-five-minutes). If you already registered the server, setup preserves that entry, even if disabled.

**Disconnect or upgrade.** Note the path from `codex mcp get twohundredish`. Run `codex mcp remove twohundredish`. For a managed install, remove only its corresponding `~/.200ish/codex-…` directory once old sessions have closed. Run setup again to install a newer version or refresh the Node path after moving Node. A checkout-based registration uses the source directory instead.

### From a local archive

From the [source checkout](https://github.com/hicksonhaziel/200ish), run `npm ci` and `npm pack`, then `npx --yes ./200ish-0.2.0.tgz setup codex`. This uses the same managed installation as the registry command. For a direct connection to a development checkout, use the manual steps below.

## Claude Code and other clients

With Node.js 22.13+, npm and [Claude Code](https://code.claude.com/docs/en/mcp), register a local server at user scope and check its status.

```sh
claude mcp add --scope user twohundredish -- npx --yes -p 200ish@0.2.0 -p solami@0.1.56 200ish mcp
claude mcp get twohundredish
```

The first launch needs npm registry access. Expect **Connected**. Start a fresh Claude Code session and try the [page 3 example](#first-five-minutes). Remove with `claude mcp remove --scope user twohundredish`.

Other clients that accept `mcpServers` can use the same server process. Merge this entry into your settings and restart your client. Your client must be able to launch `npx`.

```json
{
  "mcpServers": {
    "twohundredish": {
      "command": "npx",
      "args": ["--yes", "-p", "200ish@0.2.0", "-p", "solami@0.1.56", "200ish", "mcp"]
    }
  }
}
```

The [integration menu](https://200ish.vercel.app/#integrate) also provides copyable commands and prompts for the chosen failure page. Use the checkout option below if your environment requires a permanent executable path.

## Connect

### Build from source

Use Node 22.13+ and run these commands in a POSIX shell. If you already cloned the repository, start at `npm ci` in its root.

```sh
git clone https://github.com/hicksonhaziel/200ish.git
cd 200ish
npm ci
npm run mcp:check
```

The check builds the CLI, starts a temporary stdio server and calls it through the official MCP client. Expect six tools, 2,000 missing IDs in the first SDK export and 10,000 unique IDs in the second. The check leaves your editor settings alone.

Choose one client below. Run the command from the same checkout and keep that directory in place. Start a fresh agent session after connecting.

### [Codex](https://developers.openai.com/codex/mcp/)

```sh
codex mcp add twohundredish -- node "$PWD/dist/cli.js" mcp
```

Check with `codex mcp get twohundredish`. Remove with `codex mcp remove twohundredish`.

### [Claude Code](https://code.claude.com/docs/en/mcp)

```sh
claude mcp add --scope user twohundredish -- node "$PWD/dist/cli.js" mcp
claude mcp get twohundredish
```

User scope lets you run the server from another project. Remove with `claude mcp remove --scope user twohundredish`.

### Other stdio clients

For a client using `mcpServers`, merge the entry into your config and substitute the absolute path to the file on your machine.

```json
{
  "mcpServers": {
    "twohundredish": {
      "command": "node",
      "args": ["/absolute/path/to/200ish/dist/cli.js", "mcp"]
    }
  }
}
```

Keep the client process and the project test on the same machine and network namespace. A cloud sandbox or a separate container may have a different loopback interface.

## Choose an agent task

Open **MCP** in the playground, then **2. Try it**. Pick **SDK example** to check the bundled client, **Saved trace** to review recorded evidence, or **My exporter** to test your own application. Copy the prompt into a connected agent. The browser supplies instructions and never changes your editor settings.

<img src="images/agent.png" width="540" alt="One-command Codex setup and expected SDK results">

## First five minutes

Start with the bundled example.

> Call run_example for page 3. Explain how two files with 10,000 rows and identical request histories can have different account counts. Label this as an example.

Then try the real project-test workflow from the checkout.

> Start a 200ish run with page 3 and fault once. Pass its URL through ISH_RPC_URL to the example export test with ISH_DEMO_BUG=1. Expect the test to fail. Inspect the run. Start a fresh identical run and repeat the test with ISH_DEMO_BUG=0. Compare runs, report missing and repeated IDs plus the first duplicate row numbers, then close both runs. Never use live credentials or print either URL.

The command the host runs for each attempt is `node --test examples/export/export.test.mjs`, with the environment variables scoped to that process. The [stdio integration test](../test/mcp.test.mjs) exercises this workflow using the official TypeScript client and two independent test processes.

## Review a saved trace

Choose **Save trace** in the playground. Attach the JSON to an agent with access to your local MCP server. You can also attach two files to compare different recovery strategies for the same scenario.

> Use review_trace with the first JSON object as trace and the second as after. Compare missing and repeated IDs and tell me whether the requests changed. Use only the recorded evidence. Leave my code untouched.

The tool accepts a trace object, including the `record` field of an inspection. It validates the history, derives the verdict and reports the source. No original run ID or open fixture is needed. Treat imported counts as reported data. A trace cannot establish which file was parsed.

## Use your application

Replace the sample writer and parser as shown in the [local guide](local.md). The test must read the temporary URL, point its SDK at the fixture, and submit the final public keys. Then ask the agent to apply the same failure twice.

> Reproduce the page-three rate limit in our Solami exporter. Run the real test against a local 200ish fixture. Check the IDs from the written file. If the output is wrong, fix the exporter, keep the regression test, and rerun the same case. Compare the runs. If IDs were never submitted, say unverified. Keep every endpoint local.

| Tool | Arguments | What it returns |
| --- | --- | --- |
| `review_trace` | `trace`, optional `after` | Recomputed verdict from a saved trace and optional comparison. No access to files, URLs or running fixtures. |
| `run_example` | optional `page` | Two real SDK examples, explicitly labeled `bundled-example`. No project test is executed. |
| `start_run` | optional `page`, `fault` | Run ID, private loopback URL, fixture settings and attachment instructions |
| `inspect_run` | `runId` | Request steps, output counts, fault and terminal flags, verdict and reasons |
| `compare_runs` | `before`, `after` run IDs | Side-by-side counts and whether the request histories match. Both scenarios must match. |
| `close_run` | `runId` | Releases the listener and forgets the trace. Repeating it is safe. |

Pages can be 2, 3 or 7. Faults can be `once`, `always` or `none`. The default is a single rejection at page 3. The server permits eight concurrent runs or demonstrations. Stored runs expire after ten minutes without fixture activity and on process shutdown. Inspect and compare within one MCP session.

## Prompts and resources

Clients that support [MCP prompts and resources](https://modelcontextprotocol.io/docs/learn/server-concepts) can discover the testing recipe and read evidence without starting another tool.

| Item | How to use it |
| --- | --- |
| Prompt `audit_export` | Request a project audit with an optional page argument of `"2"`, `"3"` or `"7"`. It defaults to 3. The browser’s **Copy agent task** supplies the same instructions. |
| Resource `ish://fixture/solami-accounts-v1` | Read the exact RPC method, parameters, cursor rules, dummy token, limits and output requirements. |
| Template `ish://runs/{runId}/trace.json` | Read a snapshot of a run in this session. It contains the same JSON as the `record` field of `inspect_run`. |

To bring a result into the playground, open **Import trace → Paste JSON**. Paste the resource text or the structured result of `inspect_run`. To compare a fix, start a fresh run with the same settings and paste that result under **Compare traces**. The viewer recomputes the verdict from the recorded counts and rejects a conflicting summary.

You can also save the resource text or just the `record` field as a trace file. Copy evidence before calling `close_run`. Keep the `start_run` response private because it includes the temporary RPC URL.

### What is shared

The review tool receives only the supplied trace objects. The start response includes the private endpoint needed to connect a test. The other results use aggregate counts and row numbers. The tools cannot accept shell commands, file paths, destination URLs or a claimed verdict. The local verifier calculates counts from submitted IDs. An honest test must supply the real output. The tool cannot authenticate imported traces or verify which file a test parsed.

### Troubleshooting

- **Unverified after ten pages.** The client read the fixture but never submitted the export. Call `attachCase(url).assertOutput(ids)` after parsing the saved file.
- **Run expired.** Start a new case. Some clients create a separate server for each command. Use one long-running session for start, inspect and compare.
- **Connection refused.** Check that the working test shares the MCP process's loopback network and that its URL is fresh.
- **Unexpected SDK error.** Keep the URL intact and use the literal dummy token `local-only`. The mock accepts only the documented fixture parameters.

The [MCP Inspector](https://modelcontextprotocol.io/docs/tools/inspector) can also discover the server without configuring an agent. Use a Node version supported by your Inspector build.

```sh
npx @modelcontextprotocol/inspector --cli node dist/cli.js mcp --method tools/list
npx @modelcontextprotocol/inspector --cli node dist/cli.js mcp --method prompts/get --prompt-name audit_export --prompt-args page=7
npx @modelcontextprotocol/inspector --cli node dist/cli.js mcp --method resources/read --uri ish://fixture/solami-accounts-v1
```
