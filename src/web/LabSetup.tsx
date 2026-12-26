import { useState } from 'react'
import { ChevronDown, Play, Square, Terminal, FlaskConical } from 'lucide-react'
import { failurePages, type Scenario } from '../core/fixture'
import type { Strategy } from '../core/lab'

export const strategies = {
  keep: 'Keep rows and cap at 10,000',
  discard: 'Discard partial rows',
  append: 'Keep rows without a cap',
  stop: 'Stop on the first error',
  project: 'My project',
}

export type Plan = { strategy: Strategy; scenario: Scenario }
const notes = {
  keep: 'Restart at page 1. Earlier rows still count toward the limit.',
  discard: 'Clear the file and restart at page 1.',
  append: 'Append every page from a second scan.',
  stop: 'Finish without writing a file if any page fails.',
  project: 'Connect your test in a second terminal.',
}
const faults = {
  once: 'Rate limit once',
  always: 'Rate limit every visit',
  none: 'No fault (control)',
}

export function Setup({
  plan,
  change,
  run,
  stop,
  active,
  busy,
  disabled,
}: {
  plan: Plan
  change: (next: Plan) => void
  run: () => void
  stop: () => void
  active: boolean
  busy: boolean
  disabled: boolean
}) {
  const { strategy, scenario } = plan
  const [lastExample, remember] = useState<Strategy>('keep')
  const external = strategy === 'project'
  const locked = busy || active || disabled
  return (
    <section className="surface setup">
      <div className="section-head flex items-center">
        <h2 className="flex items-center gap-2">Test settings</h2>
      </div>
      <div className="setup-inner">
        <fieldset disabled={locked}>
          <legend>Exporter</legend>
          <div className="segment">
            <button
              aria-pressed={!external}
              onClick={() => change({ ...plan, strategy: external ? lastExample : strategy })}
            >
              <FlaskConical /> SDK example
            </button>
            <button
              aria-pressed={external}
              onClick={() => {
                if (!external) remember(strategy)
                change({ ...plan, strategy: 'project' })
              }}
            >
              <Terminal /> My project
            </button>
          </div>
        </fieldset>
        <label>
          RPC response
          <span className="setup-select">
            <select
              disabled={locked}
              value={scenario.fault}
              onChange={(e) =>
                change({
                  ...plan,
                  scenario: { ...scenario, fault: e.target.value as Scenario['fault'] },
                })
              }
            >
              {Object.entries(faults).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown />
          </span>
        </label>
        {scenario.fault !== 'none' && (
          <fieldset disabled={locked}>
            <legend>Fail on page</legend>
            <div className="segment">
              {failurePages.map((page) => (
                <button
                  aria-pressed={page === scenario.page}
                  key={page}
                  onClick={() => change({ ...plan, scenario: { ...scenario, page } })}
                >
                  Page {page}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <div>
          {!external && (
            <label>
              On error
              <span className="setup-select">
                <select
                  disabled={locked || scenario.fault === 'none'}
                  value={strategy}
                  onChange={(e) => change({ ...plan, strategy: e.target.value as Strategy })}
                >
                  {Object.entries(strategies)
                    .filter(([id]) => id !== 'project')
                    .map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          )}
          <p>
            {scenario.fault === 'none' && !external
              ? 'Fetch all ten pages in one pass.'
              : notes[strategy]}
          </p>
        </div>
        <button
          className={'btn full ' + (active ? 'secondary' : 'primary')}
          disabled={busy || disabled}
          onClick={active ? stop : run}
        >
          {active ? (
            <>
              <Square fill="currentColor" /> Stop run
            </>
          ) : (
            <>
              <Play fill="currentColor" />
              {external ? 'Start local fixture' : 'Run example'}
            </>
          )}
        </button>
      </div>
    </section>
  )
}
