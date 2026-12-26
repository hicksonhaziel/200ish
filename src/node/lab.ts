import { randomBytes, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { labAction, type LabAction, type LabResult, type LabSnapshot } from '../core/lab.js'
import { runExample } from './example.js'
import { IDLE_MS, openCase, type LocalRun } from './server.js'

const MAX_BODY = 1024

async function pageHtml() {
  try {
    return await readFile(new URL('../../web-dist/200ish.html', import.meta.url), 'utf8')
  } catch {
    throw new Error('Build the local lab first with npm run build')
  }
}

async function readAction(req: IncomingMessage) {
  const chunks: Buffer[] = []
  let bytes = 0
  for await (const chunk of req) {
    bytes += chunk.length
    if (bytes > MAX_BODY) return null
    chunks.push(chunk)
  }
  try {
    const parsed = labAction.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify(body))
}

type Begin = Extract<LabAction, { action: 'begin' }>

// A lab session owns at most one listening fixture. The two most recent
// results are kept in memory for comparison. Only the SDK example keeps a CSV.
export async function openLab(options: { html?: string; idleMs?: number } = {}) {
  const nonce = randomBytes(24).toString('hex')
  const scriptNonce = randomBytes(24).toString('base64')
  // npx runs from a cache, independently of the caller’s working directory.
  // Supply the installed examples directory only to this loopback page.
  const examples = encodeURIComponent(fileURLToPath(new URL('../../examples/', import.meta.url)))
  const html = (options.html ?? (await pageHtml()))
    .replace(
      '</head>',
      '<meta name="200ish-lab" content="' +
        nonce +
        '"><meta name="200ish-examples" content="' +
        examples +
        '"></head>',
    )
    .replace('<script type="module">', '<script nonce="' + scriptNonce + '" type="module">')
  let current: LabResult | null = null
  let previous: LabResult | null = null
  let active: LocalRun | null = null
  let csv: string | null = null
  let starting = false
  let closed = false

  function snapshot(): LabSnapshot {
    return {
      current: current && active ? { ...current, record: active.inspect() } : current,
      previous,
      rpcUrl: active && current?.strategy === 'project' ? active.rpcUrl : null,
    }
  }

  async function finish(
    id: string,
    state: Exclude<LabResult['state'], 'active'>,
    file: string | null = null,
  ) {
    if (!active || current?.id !== id) return
    const run = active
    current = { ...current, state, record: run.inspect() }
    csv = file
    active = null
    await run.close()
  }

  async function start({ strategy, scenario }: Begin) {
    starting = true
    try {
      const id = randomUUID()
      const run = await openCase(scenario, {
        idleMs: options.idleMs ?? IDLE_MS,
        onExpire: () => {
          void finish(id, 'expired')
        },
        onUpdate: (record) => {
          if (strategy === 'project' && record.output) void finish(id, 'complete')
        },
      })
      if (closed) return run.close()
      active = run
      previous = current
      current = { id, strategy, state: 'active', record: run.inspect() }
      csv = null
      if (strategy !== 'project') {
        void runExample(run, strategy).then(
          ({ csv }) => finish(id, 'complete', csv),
          () => finish(id, 'error'),
        )
      }
    } finally {
      starting = false
    }
  }

  async function respond(req: IncomingMessage, res: ServerResponse) {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    if (
      req.headers.host !== host ||
      req.headers.authorization !== undefined ||
      (req.headers.origin !== undefined && req.headers.origin !== url)
    )
      return send(res, 403, 'Forbidden')
    if (req.url === '/' && req.method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'none'; script-src 'nonce-" +
          scriptNonce +
          "'; style-src 'unsafe-inline'; font-src data:; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      })
      return res.end(html)
    }
    if (req.url !== '/api') return send(res, 404, 'Unknown path')
    if (req.method !== 'POST') return send(res, 405, 'POST required')
    if (
      req.headers.origin !== url ||
      req.headers['x-200ish-lab'] !== nonce ||
      (req.headers['sec-fetch-site'] !== undefined &&
        req.headers['sec-fetch-site'] !== 'same-origin')
    )
      return send(res, 403, 'Forbidden')
    if (req.headers['content-type']?.split(';')[0]?.trim() !== 'application/json')
      return send(res, 415, 'Expected JSON')
    if (Number(req.headers['content-length']) > MAX_BODY) return send(res, 413, 'Payload too large')
    const action = await readAction(req)
    if (closed || !action) return send(res, 400, 'Invalid action')
    switch (action.action) {
      case 'begin':
        if (starting || active) return send(res, 409, 'A run is already active')
        await start(action)
        break
      case 'stop':
        if (current?.id !== action.id || !active) return send(res, 409, 'Run has changed')
        await finish(action.id, 'stopped')
        break
      case 'csv':
        if (current?.id !== action.id || !csv) return send(res, 404, 'No example file available')
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8' })
        return res.end(csv)
      case 'status':
        break
    }
    send(res, 200, snapshot())
  }

  const server = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, (req, res) => {
    void respond(req, res).catch(() => {
      if (!res.headersSent) send(res, 400, 'Request failed')
      else res.destroy()
    })
  })
  server.maxConnections = 16
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Cannot start the local lab')
  const host = '127.0.0.1:' + address.port
  const url = 'http://' + host
  async function close() {
    if (closed) return
    closed = true
    const shutdown = once(server, 'close')
    server.close()
    server.closeAllConnections()
    if (current) await finish(current.id, 'stopped')
    await shutdown
  }
  return { url, close }
}
