import type { Scenario } from '../core/fixture.js'
import type { ExportPolicy } from './exporter.js'
import { openCase, type LocalRun } from './server.js'

export function requireExampleSdk() {
  try {
    import.meta.resolve('solami')
  } catch {
    throw new Error(
      'SDK examples require solami@0.1.56. Run npm ci in the 200ish checkout to use the lab or demo. The fixture and CLI checks work without the SDK.',
    )
  }
}

// Use the SDK for every local example. An interrupted scan has no completed
// artifact to check and should remain unverified in all clients.
export async function runExample(run: LocalRun, policy: ExportPolicy) {
  requireExampleSdk()
  const { exportAccounts, readExport } = await import('./exporter.js')
  let csv: string
  try {
    csv = await exportAccounts(run.rpcUrl, policy)
  } catch (error) {
    if (
      error instanceof Error &&
      error.name === 'SolamiError' &&
      error.message === 'Rate limited'
    ) {
      return { csv: null, record: run.inspect() }
    }
    throw error
  }
  return { csv, record: await run.submitOutput(readExport(csv)) }
}

export async function captureExample(config: Scenario, policy: ExportPolicy) {
  const run = await openCase(config)
  try {
    return await runExample(run, policy)
  } finally {
    await run.close()
  }
}
