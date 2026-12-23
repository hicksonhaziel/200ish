import { assess, type Trace } from '../core/report.js'

function num(value: number) {
  return value.toLocaleString('en-US')
}

export function summary(record: Trace) {
  const { verdict, reasons, terminalSeen, faultReached } = assess(record)
  const pages = record.steps.map((s) => s.page + (s.code ? '×' : '')).join(' → ')
  const lines = [
    verdict.toUpperCase() + '   ' + record.steps.length + ' requests   ' + (pages || '—'),
  ]
  const out = record.output
  if (out) {
    lines.push(
      num(out.rows) +
        ' rows   ' +
        num(out.unique) +
        ' unique   ' +
        num(out.repeated) +
        ' repeated   ' +
        num(out.missing) +
        ' missing   ' +
        num(out.unexpected) +
        ' unexpected',
    )
    if (out.firstRepeat)
      lines.push(
        'First repeat   Row ' +
          num(out.firstRepeat.repeat) +
          ' matches row ' +
          num(out.firstRepeat.original),
      )
    if (out.firstMissing) lines.push('First omission   Fixture row ' + num(out.firstMissing))
    if (out.firstUnexpected) lines.push('First unexpected ID   Row ' + num(out.firstUnexpected))
    if (!out.inOrder && verdict === 'passed') lines.push('Complete set in a different order')
  }
  if (
    verdict === 'unverified' ||
    !terminalSeen ||
    (!faultReached && record.scenario.fault !== 'none')
  )
    lines.push(reasons.join(' · '))
  return lines.join('\n')
}
