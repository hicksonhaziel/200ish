import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { MAX_REQUESTS, MAX_ROWS, scenario, type Scenario, type Step } from '../core/fixture.js'
import { checkIds, trace, type Output, type Trace } from '../core/report.js'
import { attachCase } from './client.js'
import { handleRpc, rpcError } from './rpc.js'

const RPC_LIMIT = 8192
const OUTPUT_LIMIT = 3 * 1024 * 1024
export const IDLE_MS = 10 * 60 * 1000

function send(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    connection: 'close',
  })
  res.end(JSON.stringify(data))
}

interface ServerOptions {
  onUpdate?: (record: Trace) => void
  onExpire?: () => void
  idleMs?: number
}

export async function openCase(settings: Partial<Scenario> = {}, options: ServerOptions = {}) {
  const config = scenario(settings)
  const token = randomBytes(16).toString('hex')
  const prefix = '/' + token
  const steps: Step[] = []
  let output: Output | null = null
  const inspect = () => trace(config, steps, output)
  let received = 0
  let closed = false
  let expiry: ReturnType<typeof setTimeout>
  function touch() {
    clearTimeout(expiry)
    expiry = setTimeout(() => {
      void close()
      options.onExpire?.()
    }, options.idleMs ?? IDLE_MS).unref()
  }
  async function close() {
    if (closed) return
    closed = true
    clearTimeout(expiry)
    const finished = once(server, 'close')
    server.close()
    server.closeAllConnections()
    await finished
  }

  async function respond(req: IncomingMessage, res: ServerResponse) {
    if (
      req.headers.host !== host ||
      req.headers.origin !== undefined ||
      req.headers['sec-fetch-site'] !== undefined ||
      req.headers.authorization !== undefined
    ) {
      return send(res, 403, { error: 'Only local Node clients with a dummy token are supported' })
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'POST required' })
    const isOutput = req.url === prefix + '/output'
    if (
      !isOutput &&
      req.url !== prefix + '/sol' &&
      req.url !== prefix + '/sol?api_key=local-only'
    ) {
      return send(res, 404, { error: 'Use the exact run URL and local-only as the SDK token' })
    }
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') {
      return send(res, 415, { error: 'Expected application/json' })
    }
    if (++received > MAX_REQUESTS + 8) return send(res, 429, { error: 'Request budget exhausted' })
    const limit = isOutput ? OUTPUT_LIMIT : RPC_LIMIT
    if (Number(req.headers['content-length']) > limit)
      return send(res, 413, { error: 'Body too large' })
    let bytes = 0
    const chunks: Buffer[] = []
    for await (const chunk of req) {
      bytes += chunk.length
      if (bytes > limit) return send(res, 413, { error: 'Body too large' })
      chunks.push(chunk)
    }
    let body: unknown
    try {
      body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch {
      return send(res, 400, rpcError(null, -32700, 'Invalid JSON'))
    }
    if (closed || output) return send(res, 409, { error: 'Run already finalized' })
    if (isOutput) {
      if (
        typeof body !== 'object' ||
        !body ||
        !('ids' in body) ||
        Object.keys(body).length !== 1 ||
        !Array.isArray(body.ids) ||
        body.ids.length > MAX_ROWS ||
        body.ids.some((k) => typeof k !== 'string' || k.length > 128)
      ) {
        return send(res, 400, { error: 'Expected at most 20,000 string IDs' })
      }
      output = checkIds(body.ids)
      touch()
      res.once('finish', () => options.onUpdate?.(inspect()))
      return send(res, 200, inspect())
    }
    if (steps.length >= MAX_REQUESTS) return send(res, 429, { error: 'Request budget exhausted' })
    const previous = steps.length
    const result = handleRpc(config, steps, body)
    if (steps.length !== previous) {
      touch()
      const snapshot = inspect()
      res.once('finish', () => options.onUpdate?.(snapshot))
    }
    send(res, 200, result)
  }

  const server = createServer({ requestTimeout: 15000, headersTimeout: 5000 }, (req, res) => {
    void respond(req, res).catch(() => {
      if (!res.headersSent) send(res, 400, { error: 'Invalid request' })
      else res.destroy()
    })
  })
  server.maxConnections = 8
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Cannot bind local fixture')
  const host = '127.0.0.1:' + address.port
  touch()
  return { ...attachCase('http://' + host + prefix + '/sol'), inspect, close }
}
export type LocalRun = Awaited<ReturnType<typeof openCase>>
