import { expectedIds, PAGE_SIZE, scenarioSchema, type Scenario } from '../core/fixture'
import { traceSchema, type Trace } from '../core/report'
import { replay, type Snapshot } from '../core/replay'
import { simulate } from '../core/simulate'

export const REPO = 'https://github.com/hicksonhaziel/200ish'
export const GUIDE = REPO + '/blob/main/docs/'
export type Policy = 'keep' | 'discard'
export type Page = Scenario['page']
export type Settings = { page: Page; policy: Policy }

export const initial: Settings = { page: 3, policy: 'keep' }
export function scenarioLabel({ page, fault }: Scenario) {
  if (fault === 'none') return 'Control run · No rate limit'
  return (
    'Page ' + page + (fault === 'once' ? ' · Rate limited once' : ' · Rate limited on every visit')
  )
}

export function readLink(): Settings {
  const params = new URLSearchParams(location.hash.slice(1))
  const page = scenarioSchema.shape.page.safeParse(Number(params.get('page')))
  if (params.get('v') !== '1' || !page.success) return initial
  return { page: page.data, policy: params.get('policy') === 'discard' ? 'discard' : 'keep' }
}

export function shareLink({ page, policy }: Settings) {
  const base = location.protocol === 'file:' ? '' : location.origin + location.pathname
  return base + '#v=1&page=' + page + '&policy=' + policy
}

export function createView({ page, policy }: Settings) {
  const { record, ids, sourceRequests } = simulate({ page, fault: 'once' }, policy)
  const expected = expectedIds()
  const seen = new Map<string, number>()
  const repeats: number[] = []
  const pairs = new Map<number, number>()
  for (const [i, id] of ids.entries()) {
    const original = seen.get(id)
    if (original !== undefined) {
      repeats.push(i)
      pairs.set(i, original)
      pairs.set(original, i)
    } else seen.set(id, i)
  }
  const missing: number[] = []
  expected.forEach((id, i) => {
    if (!seen.has(id)) missing.push(i)
  })
  const blocks = sourceRequests.map((request, i) => {
    const offset = i * PAGE_SIZE
    return {
      page: record.steps[request - 1]!.page,
      request,
      offset,
      repeated: (pairs.get(offset) ?? offset) < offset,
    }
  })
  return {
    record,
    ids,
    blocks,
    pairs,
    repeats,
    missing,
    expected,
    frames: replay(record.steps, policy),
  }
}
export type View = ReturnType<typeof createView>
export type Selection =
  { kind: 'request'; index: number } | { kind: 'row' | 'missing'; index: number } | { kind: 'code' }

export const format = (value: number) => value.toLocaleString('en-US')
export const pad = (value: number) => String(value).padStart(2, '0')
export function shorten(id: string, len = 7) {
  return id.slice(0, len) + '…' + id.slice(-len)
}

export function explainStep(frame: Snapshot, view: View, policy: Policy, inReplay: boolean) {
  const step = view.record.steps[frame.request - 1]!
  const prior = format((view.record.scenario.page - 1) * PAGE_SIZE)
  if (frame.disposition === 'limited') {
    if (inReplay)
      return 'Rate limited on page ' + step.page + '. The SDK stopped after ' + prior + ' rows.'
    return policy === 'discard'
      ? 'The SDK stopped on page ' +
          step.page +
          '. Discarding the first ' +
          prior +
          ' rows lets the second attempt write every ID once.'
      : 'The SDK stopped on page ' +
          step.page +
          '. Keeping the first ' +
          prior +
          ' rows on restart pushed ' +
          format(view.record.output!.missing) +
          ' accounts out of the CSV.'
  }
  if (frame.disposition === 'trimmed')
    return (
      'Page ' +
      step.page +
      ' arrived after the 10,000-row cut. Its ' +
      format(PAGE_SIZE) +
      ' rows were trimmed from the export.'
    )
  if (frame.disposition === 'discarded' && !inReplay)
    return (
      'The retry cleared these ' +
      format(PAGE_SIZE) +
      ' rows. Request ' +
      pad(view.record.scenario.page + step.page) +
      ' supplied the final copy of page ' +
      step.page +
      '.'
    )
  if (frame.disposition === 'repeated')
    return (
      'Page ' +
      step.page +
      ' was already in memory. This request added ' +
      format(PAGE_SIZE) +
      ' repeated rows.'
    )
  if (frame.cleared)
    return (
      'The new attempt cleared ' +
      format(frame.cleared) +
      ' partial rows and started again from page 1.'
    )
  if (step.page === 10)
    return 'The final cursor is null. The exporter now has all 10,000 distinct accounts.'
  return (
    'Page ' +
    step.page +
    ' added ' +
    format(PAGE_SIZE) +
    ' accounts. The exporter now holds ' +
    format(frame.buffered) +
    ' rows.'
  )
}

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function readTrace(file: File): Promise<Trace> {
  if (file.size > 65536) throw new Error('Choose a 200ish trace under 64 KiB.')
  try {
    return traceSchema.parse(JSON.parse(await file.text()))
  } catch {
    throw new Error(
      'This file is not a valid 200ish v1 trace. Use the JSON file saved with --trace.',
    )
  }
}

export function agentTask(page: Page) {
  return (
    'Use the 200ish MCP server to test our actual Solami getProgramAccountsV2 exporter. Start a run with page ' +
    page +
    ' and fault "once". Use the returned loopback URL only, with the dummy token local-only. Run the project test against this fixture, submit the public keys parsed from the finished export via attachCase(url).assertOutput(ids), and inspect the result. If IDs repeat or are missing, fix the exporter and keep a regression test. Start the same scenario again and compare both runs. Report the first repeated data rows and before/after counts. If no output was submitted, say unverified. Never print the URL or use real credentials. Close both runs.'
  )
}
