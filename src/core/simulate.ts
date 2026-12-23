import { TOTAL, nextStep, pageIds, PAGE_COUNT, type Scenario, type Step } from './fixture.js'
import { checkIds, trace } from './report.js'

export type Policy = 'keep' | 'discard' | 'append' | 'stop' | 'retry-page'

// The reference client runs entirely in memory. The Node example uses the
// real SDK independently, so integration tests can catch drift between them.
export function simulate(config: Scenario, policy: Policy) {
  const steps: Step[] = []
  const sourceRequests: number[] = []
  const collected: string[] = []
  let page = 1
  let restarted = false
  while (page <= PAGE_COUNT) {
    const step = nextStep(config, steps, page)
    steps.push(step)
    if (step.code) {
      if (restarted || policy === 'stop') break
      restarted = true
      if (policy === 'retry-page') continue
      if (policy === 'discard') {
        collected.length = 0
        sourceRequests.length = 0
      }
      page = 1
      continue
    }
    collected.push(...pageIds(page))
    sourceRequests.push(steps.length)
    page++
  }
  const complete = page > PAGE_COUNT
  const ids = policy === 'keep' ? collected.slice(0, TOTAL) : collected
  return {
    ids,
    sourceRequests: sourceRequests.slice(0, policy === 'keep' ? PAGE_COUNT : undefined),
    record: trace(config, steps, complete ? checkIds(ids) : null),
  }
}

export function toCsv(ids: readonly string[]): string {
  return ['pubkey', ...ids, ''].join('\n')
}
