import { useState } from 'react'
import { ArrowLeftRight, Copy } from 'lucide-react'
import { compare, type Trace } from '../core/report'
import { CopyButton } from './components'
import { format, scenarioLabel } from './model'

type Result = ReturnType<typeof compare>['before']

function source(trace: Trace) {
  return trace.source === 'browser' ? 'Simulation' : 'Local trace'
}

function evidence(result: Result) {
  const o = result.output
  return [
    format(result.requests),
    ...(o
      ? [o.rows, o.unique, o.repeated, o.missing, o.unexpected].map(format)
      : Array<string>(5).fill('—')),
  ]
}

function changeSummary(before: Result, after: Result) {
  const a = before.output,
    b = after.output
  if (!a || !b) return 'Output is missing for at least one run.'
  if (before.verdict === 'passed' && after.verdict === 'passed') {
    const delta = after.requests - before.requests
    return delta
      ? 'Same complete set, ' +
          format(Math.abs(delta)) +
          (delta < 0 ? ' fewer' : ' more') +
          (Math.abs(delta) === 1 ? ' request.' : ' requests.')
      : 'Both exports contain every expected ID once.'
  }
  const changes = [
    [a.missing - b.missing, 'missing IDs'],
    [a.repeated - b.repeated, 'repeated rows'],
    [a.unexpected - b.unexpected, 'unexpected IDs'],
  ] as const
  return (
    changes
      .filter(([n]) => n)
      .map(([n, label]) => format(Math.abs(n)) + (n > 0 ? ' fewer ' : ' more ') + label)
      .join(' · ') || 'The discrepancy counts are unchanged.'
  )
}

function Verdict({ result }: { result: Result }) {
  const color =
    result.verdict === 'passed' ? 'good' : result.verdict === 'failed' ? 'bad' : 'running'
  return <span className={'badge ' + color}>{result.verdict}</span>
}

const metrics = [
  'Requests',
  'Total rows',
  'Unique IDs',
  'Repeated rows',
  'Missing IDs',
  'Unexpected IDs',
]

export function Comparison({
  first,
  second,
  labels,
}: {
  first: Trace
  second: Trace
  labels?: [string, string]
}) {
  const [flipped, setFlipped] = useState(false)
  const [left, right] = flipped ? [second, first] : [first, second]
  const { before, after, sameRequests, scenario } = compare(left, right)
  const sources = labels ?? [source(first), source(second)]
  const [leftLabel, rightLabel] = flipped ? [sources[1], sources[0]] : sources
  const a = evidence(before)
  const b = evidence(after)
  const history = sameRequests ? 'Same request history' : 'Request histories differ'
  const heading = scenarioLabel(scenario) + ' · ' + history
  const summary = changeSummary(before, after)
  const report = [
    '**200ish · Recorded export comparison**',
    heading,
    summary,
    '',
    '| Check | Before (' + leftLabel + ') | After (' + rightLabel + ') |',
    '| --- | ---: | ---: |',
    '| Verdict | ' + before.verdict + ' | ' + after.verdict + ' |',
    ...metrics.map((label, i) => '| ' + label + ' | ' + a[i] + ' | ' + b[i] + ' |'),
  ].join('\n')
  return (
    <>
      <p role="status">
        {heading}
        <br />
        <strong>{summary}</strong>
      </p>
      <table className="comparison">
        <thead>
          <tr>
            <th scope="col">Export</th>
            <th scope="col">
              Before<small>{leftLabel}</small>
            </th>
            <th scope="col">
              After<small>{rightLabel}</small>
            </th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Verdict</th>
            <td>
              <Verdict result={before} />
            </td>
            <td>
              <Verdict result={after} />
            </td>
          </tr>
          {metrics.map((label, i) => (
            <tr key={label} className={a[i] !== b[i] ? 'different' : ''}>
              <th scope="row">{label}</th>
              <td>{a[i]}</td>
              <td>{b[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="fine">
        {!before.output || !after.output ? 'A dash means no output was submitted. ' : ''}
        Counts come from the recorded traces. No CSV data was loaded.
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button className="quiet" onClick={() => setFlipped(!flipped)}>
          <ArrowLeftRight /> Swap order
        </button>
        <CopyButton
          key={String(flipped)}
          className="btn primary"
          label="Copy report as Markdown"
          text={report}
        >
          <Copy /> Copy report
        </CopyButton>
      </div>
    </>
  )
}
