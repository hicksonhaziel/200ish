import { assess, traceSchema, type Trace } from '../core/report.js'

export function validateLocalUrl(rpcUrl: string): string {
  const match = /^http:\/\/127\.0\.0\.1:([1-9]\d{0,4})\/([0-9a-f]{32})\/sol$/.exec(rpcUrl)
  if (!match || Number(match[1]) > 65535 || new URL(rpcUrl).href !== rpcUrl) {
    throw new Error('Expected the unmodified loopback URL from a local 200ish run')
  }
  return rpcUrl
}

export class OutputError extends Error {
  constructor(readonly record: Trace) {
    const pair = record.output?.firstRepeat
    const detail = pair
      ? ' (first repeat at data rows ' + pair.original + ' and ' + pair.repeat + ')'
      : ''
    super('200ish: ' + assess(record).reasons.join(', ') + detail)
    this.name = 'OutputError'
  }
}

export function requirePass(record: Trace) {
  if (assess(record).verdict !== 'passed') throw new OutputError(record)
  return record
}

// This also works across processes, e.g. a project test attached to an MCP run.
export function attachCase(url: string) {
  const rpcUrl = validateLocalUrl(url)
  async function submitOutput(ids: readonly string[]) {
    const response = await fetch(rpcUrl.replace(/\/sol$/, '/output'), {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ids }),
    })
    if (!response.ok)
      throw new Error(
        'Output submission failed (' +
          response.status +
          '). Use a fresh local run and a list of public keys.',
      )
    return traceSchema.parse(await response.json())
  }
  return {
    rpcUrl,
    submitOutput,
    async assertOutput(ids: readonly string[]) {
      return requirePass(await submitOutput(ids))
    },
  }
}
