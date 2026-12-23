import test from 'node:test'
import { openCase, attachCase } from '200ish'
import { exportAccounts, readExport } from '200ish/example'

test('a restarted Solami scan exports every account exactly once', async (t) => {
  const url = process.env.ISH_RPC_URL
  const run = url ? attachCase(url) : await openCase({ page: 3, fault: 'once' })
  if ('close' in run) t.after(run.close)

  // Replace these two calls with the exporter and parser in your project.
  // Pass the IDs from the actual file, after all writing and trimming.
  const csv = await exportAccounts(
    run.rpcUrl,
    process.env.ISH_DEMO_BUG === '1' ? 'keep' : 'discard',
  )
  const ids = readExport(csv)
  await run.assertOutput(ids)
})
