import { setTimeout as wait } from 'node:timers/promises'
import { builder, SolamiError } from 'solami'
import { PROGRAM, PAGE_SIZE, TOTAL } from '../core/fixture.js'
import { toCsv } from '../core/simulate.js'
import { validateLocalUrl } from './client.js'

export type ExportPolicy = 'keep' | 'discard' | 'append' | 'stop'

// An intentionally small example of application-level recovery. Solami 0.1.56
// exposes the message but wraps the numeric code in a generic RPC_ERROR.
export async function exportAccounts(
  url: string,
  policy: ExportPolicy = 'discard',
): Promise<string> {
  const base = validateLocalUrl(url)
  const client = await builder()
    .withRpc('local-only')
    .rpcBase(base)
    .wsBase(base.replace('http:', 'ws:'))
    .build()
  const rows: string[] = []
  for (let attempt = 1; attempt <= 2; attempt++) {
    if (policy === 'discard') rows.length = 0
    try {
      for await (const account of client.rpc().getProgramAccountsV2(PROGRAM, {
        limit: PAGE_SIZE,
        filters: [{ dataSize: 165 }],
        encoding: 'base64',
      }))
        rows.push(account.pubkey)
      return toCsv(policy === 'keep' ? rows.slice(0, TOTAL) : rows)
    } catch (error) {
      if (
        policy === 'stop' ||
        attempt === 2 ||
        !(error instanceof SolamiError) ||
        error.code !== 'RPC_ERROR' ||
        error.message !== 'Rate limited'
      )
        throw error
      // One bounded retry for this synthetic fixture only.
      await wait(100)
    }
  }
  throw new Error('No complete scan')
}

// Only the bundled, single-column base58 example has this exact CSV shape.
export function readExport(csv: string): string[] {
  const lines = csv.split(/\r?\n/)
  if (
    lines.pop() !== '' ||
    lines.shift() !== 'pubkey' ||
    lines.some((k) => !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(k))
  ) {
    throw new Error('Expected a single-column 200ish example export')
  }
  return lines
}
