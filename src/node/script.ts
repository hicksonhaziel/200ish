import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createServer as createSecureServer } from 'node:https'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { MAX_REQUESTS, RATE_LIMIT } from '../core/fixture.js'
import { envelope, rpcError } from './rpc.js'
import { IDLE_MS } from './server.js'

const read = z.object({
  method: z.string().regex(/^get[A-Z][a-zA-Z0-9]{0,124}$/),
  params: z.array(z.json()),
})
const step = z.union([
  read.extend({ result: z.json(), responseId: z.union([z.int(), z.string()]).optional() }).strict(),
  read.extend({ rateLimit: z.literal(true) }).strict(),
])

export type ReadStep = { method: string; params: unknown[] } & (
  { result: unknown; responseId?: string | number } | { rateLimit: true }
)
type Visit = {
  method: string
  requestId: number | string
  responseId: number | string
  code: number | null
}

/** One ordered sequence of local reads. Assert the application's output separately. */
export async function openReadScript(
  steps: readonly ReadStep[],
  tls?: { key: Buffer; cert: Buffer },
) {
  const script = z.array(step).min(1).max(MAX_REQUESTS).parse(steps)
  const history: Visit[] = []
  const path = '/' + randomBytes(16).toString('hex') + '/sol'
  let failed = false
  let host: string
  function reject(res: ServerResponse, status: number) {
    failed = true
    res.writeHead(status, { connection: 'close' }).end()
  }
  async function respond(req: IncomingMessage, res: ServerResponse) {
    if (
      req.headers.host !== host ||
      req.url !== path ||
      req.method !== 'POST' ||
      ['authorization', 'x-api-key', 'cookie', 'origin', 'sec-fetch-site'].some(
        (key) => req.headers[key] !== undefined,
      )
    )
      return reject(res, 403)
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
      return reject(res, 415)
    const chunks: Buffer[] = []
    let size = 0
    for await (const chunk of req) {
      size += chunk.length
      if (size > 8192) return reject(res, 413)
      chunks.push(chunk)
    }
    const request = envelope.parse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    const next = script[history.length]
    if (
      failed ||
      !next ||
      request.method !== next.method ||
      !isDeepStrictEqual(request.params, next.params)
    )
      return reject(res, 409)
    const reply =
      'rateLimit' in next
        ? rpcError(request.id, RATE_LIMIT, 'Rate limited')
        : { jsonrpc: '2.0', id: next.responseId ?? request.id, result: next.result }
    history.push({
      method: next.method,
      requestId: request.id,
      responseId: reply.id ?? request.id,
      code: 'error' in reply ? reply.error.code : null,
    })
    res
      .writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        connection: 'close',
      })
      .end(JSON.stringify(reply))
  }
  function handle(req: IncomingMessage, res: ServerResponse) {
    void respond(req, res).catch(() => reject(res, 400))
  }
  const options = { requestTimeout: 15000, headersTimeout: 5000 }
  const server = tls
    ? createSecureServer({ ...options, ...tls }, handle)
    : createServer(options, handle)
  server.maxConnections = 8
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Cannot bind read script')
  host = '127.0.0.1:' + address.port
  const expiry = setTimeout(() => void close(), IDLE_MS).unref()
  async function close() {
    clearTimeout(expiry)
    if (!server.listening) return
    const finished = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await finished
  }
  return {
    rpcUrl: (tls ? 'https://' : 'http://') + host + path,
    inspect: () => structuredClone(history),
    assertComplete() {
      if (failed) throw new Error('Unexpected request after ' + history.length + ' matching reads')
      if (history.length !== script.length)
        throw new Error('Expected ' + script.length + ' reads, saw ' + history.length)
    },
    close,
  }
}
