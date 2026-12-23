import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

// Exercise the client interface used by the exact web3.js dependency under
// Solami. This guards the scoped jayson override in package.json.
test('the SDK dependency can still encode and match JSON-RPC replies', async () => {
  const { Connection } = createRequire(import.meta.resolve('solami'))('@solana/web3.js')
  const requests = []
  const connection = new Connection('http://127.0.0.1:8899', {
    fetch: async (_url, options) => {
      const request = JSON.parse(options.body)
      requests.push(request)
      const reply =
        requests.length === 1
          ? { result: 42 }
          : { error: { code: -32005, message: 'Rate limited' } }
      return Response.json({ jsonrpc: '2.0', id: request.id, ...reply })
    },
  })
  assert.equal(await connection.getSlot(), 42)
  await assert.rejects(connection.getSlot(), /Rate limited/)
  assert.deepEqual(
    requests.map((r) => r.method),
    ['getSlot', 'getSlot'],
  )
  assert.ok(requests.every((r) => r.jsonrpc === '2.0' && typeof r.id === 'string' && r.id))
  assert.notEqual(requests[0].id, requests[1].id)
})
