import type { Scenario } from './fixture.js'

// The browser's "Copy agent task" and the optional MCP prompt describe the
// same project workflow, including what to do if a file is never produced.
export function agentTask(page: Scenario['page']) {
  return [
    'Test our Solami getProgramAccountsV2 exporter using the 200ish MCP server. The bundled run_example cannot verify our project.',
    '1. Read the fixture contract at ish://fixture/solami-accounts-v1 if available. Call start_run with page ' +
      page +
      ' and fault "once".',
    '2. Run the project test in its own process with ISH_RPC_URL set to the private loopback URL and the dummy token local-only. Use no real credentials or live endpoints. Never include the URL in your report.',
    '3. Parse the finished export and submit its public keys with attachCase(url).assertOutput(ids). Call inspect_run even if the test fails. Unless IDs were submitted, report unverified.',
    '4. If IDs are missing or repeated, fix the exporter within the authorized task and keep a regression test. Start a fresh identical case, run the same test and call compare_runs. Report before and after counts, the first repeated row numbers and whether the same requests were made.',
    '5. Save any requested trace from the record field only. Call close_run for each run, even if a test fails.',
  ].join('\n')
}
