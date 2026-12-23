import { test } from 'node:test'
import assert from 'node:assert/strict'
import { replay } from '../dist/core/replay.js'
import { simulate } from '../dist/core/simulate.js'
import { pageIds } from '../dist/core/fixture.js'

for (const faultPage of [2, 3, 7]) {
  test('the replay explains every source page when request ' + faultPage + ' fails', () => {
    const config = { page: faultPage, fault: 'once' }
    for (const policy of ['keep', 'discard']) {
      const run = simulate(config, policy)
      const frames = replay(run.record.steps, policy)
      const fault = frames[faultPage - 1]
      const recovery = frames[faultPage]
      const end = frames.at(-1)
      const prior = (faultPage - 1) * 1000
      assert.equal(fault.disposition, 'limited')
      assert.equal(fault.received, prior)
      assert.equal(fault.buffered, prior)
      assert.equal(recovery.attempt, 2)
      assert.equal(recovery.cleared, policy === 'keep' ? 0 : prior)
      assert.equal(recovery.disposition, policy === 'keep' ? 'repeated' : 'written')
      assert.equal(frames[0].disposition, policy === 'keep' ? 'written' : 'discarded')
      assert.equal(end.disposition, policy === 'keep' ? 'trimmed' : 'written')
      assert.equal(end.received, 10000 + prior)
      assert.equal(end.overCap, policy === 'keep' ? prior : 0)
      assert.equal(end.visible, run.ids.length)
      assert.equal(end.unique, new Set(run.ids).size)
      assert.deepEqual(end.sourceRequests, run.sourceRequests)
      assert.deepEqual(
        end.sourceRequests.flatMap((n) => pageIds(run.record.steps[n - 1].page)),
        run.ids,
      )
      for (const frame of frames) {
        assert.ok(
          frame.sourceRequests.every(
            (n) => n <= frame.request && run.record.steps[n - 1].code === null,
          ),
        )
        assert.equal(frame.visible + frame.overCap, frame.buffered)
      }
    }
  })
}
