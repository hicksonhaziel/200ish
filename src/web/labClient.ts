import { useCallback, useEffect, useRef, useState } from 'react'
import { labSnapshot, type LabAction, type LabSnapshot } from '../core/lab'

const token = document.querySelector<HTMLMetaElement>('meta[name="200ish-lab"]')?.content
export const hasLab =
  !!token &&
  /^[0-9a-f]{48}$/.test(token) &&
  location.protocol === 'http:' &&
  location.hostname === '127.0.0.1'

async function request(action: LabAction) {
  if (!hasLab) throw new Error('Local lab unavailable')
  return fetch('/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-200ish-lab': token! },
    credentials: 'omit',
    mode: 'same-origin',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify(action),
  })
}

export async function exampleFile(id: string) {
  const response = await request({ action: 'csv', id })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/csv'))
    throw new Error('This file is no longer available. Run the example again.')
  return response.text()
}

export function useLab() {
  const [data, setData] = useState<LabSnapshot | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const sequence = useRef(0)
  const send = useCallback(async (action: Exclude<LabAction, { action: 'csv' }>) => {
    const revision = ++sequence.current
    if (action.action !== 'status') setBusy(true)
    try {
      let response = await request(action)
      // Another tab may have started or completed a run since the last snapshot.
      if (response.status === 409) response = await request({ action: 'status' })
      if (!response.ok) throw new Error('Session unavailable')
      const result = labSnapshot.parse(await response.json())
      if (sequence.current !== revision) return
      setData(result)
      setError('')
    } catch {
      if (sequence.current === revision)
        setError(
          'Connection lost. Check the lab terminal or open the address printed by npm start.',
        )
    } finally {
      if (sequence.current === revision) setBusy(false)
    }
  }, [])
  useEffect(() => {
    void send({ action: 'status' })
    return () => {
      sequence.current++
    }
  }, [send])
  useEffect(() => {
    if (error || busy || data?.current?.state !== 'active') return
    const timer = window.setTimeout(() => void send({ action: 'status' }), data.rpcUrl ? 550 : 180)
    return () => clearTimeout(timer)
  }, [data, error, busy, send])
  useEffect(() => {
    if (busy || error) return
    const refresh = () => void send({ action: 'status' })
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [busy, error, send])
  return { data, send, busy, error }
}
