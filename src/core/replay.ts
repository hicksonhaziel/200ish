import { PAGE_COUNT, PAGE_SIZE, TOTAL, type Step } from './fixture.js'

export type Recovery = 'keep' | 'discard'
export type Disposition = 'written' | 'repeated' | 'limited' | 'discarded' | 'trimmed'
export type Snapshot = {
  request: number
  attempt: number
  received: number
  buffered: number
  cleared: number
  overCap: number
  visible: number
  unique: number
  sourceRequests: number[]
  disposition: Disposition
}

// One short list of page references per step. IDs and account payloads are
// never copied here. This models the two bundled restart policies only.
export function replay(steps: readonly Step[], recovery: Recovery): Snapshot[] {
  let received = 0
  let attempt = 1
  let buffer: number[] = []
  const frames: Snapshot[] = []
  for (const [i, step] of steps.entries()) {
    let cleared = 0
    if (i !== 0 && step.page === 1) {
      attempt++
      if (recovery === 'discard') {
        cleared = buffer.length * PAGE_SIZE
        buffer = []
      }
    }
    const wasRepeated = buffer.some((r) => steps[r - 1]!.page === step.page)
    if (!step.code) {
      received += PAGE_SIZE
      buffer.push(i + 1)
    }
    const sources = recovery === 'keep' ? buffer.slice(0, PAGE_COUNT) : [...buffer]
    const buffered = buffer.length * PAGE_SIZE
    frames.push({
      request: i + 1,
      attempt,
      received,
      buffered,
      cleared,
      overCap: recovery === 'keep' ? Math.max(0, buffered - TOTAL) : 0,
      visible: sources.length * PAGE_SIZE,
      unique: new Set(sources.map((r) => steps[r - 1]!.page)).size * PAGE_SIZE,
      sourceRequests: sources,
      disposition: step.code
        ? 'limited'
        : !sources.includes(i + 1)
          ? 'trimmed'
          : wasRepeated
            ? 'repeated'
            : 'written',
    })
  }

  // The final map also explains where an earlier successful response went.
  const written = new Set(frames.at(-1)?.sourceRequests)
  if (recovery === 'discard') {
    for (const frame of frames) {
      if (!written.has(frame.request) && frame.disposition !== 'limited')
        frame.disposition = 'discarded'
    }
  }
  return frames
}
