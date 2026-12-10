import type { CheckEvent, CheckResult, Locale, PackInfo } from '../../server/engine/types.ts'

export type CheckErrorCode = 'network' | 'too_large' | 'rate_limited' | 'server'

export class CheckError extends Error {
  readonly code: CheckErrorCode
  constructor(code: CheckErrorCode) {
    super(code)
    this.code = code
  }
}

/** The server's firewall can reject a body with a suspicious link in plain text. */
export function encodeInput(text: string): string {
  const binary = Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join('')
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

/** Reads one JSON object per line, however the network splits the text. */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<CheckEvent> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  for (;;) {
    const { done, value } = await reader.read()
    pending += decoder.decode(value, { stream: !done })
    const lines = pending.split('\n')
    pending = lines.pop() ?? ''
    for (const line of lines) if (line) yield JSON.parse(line) as CheckEvent
    if (done) return
  }
}

export interface CheckRequest {
  input: string
  packs: string[]
  locale: Locale
}

export async function check(request: CheckRequest, signal: AbortSignal, onEvent: (event: CheckEvent) => void): Promise<CheckResult> {
  try {
    const response = await fetch('/api/check', {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', accept: 'application/x-ndjson' },
      body: JSON.stringify({ ...request, input: encodeInput(request.input), encoding: 'base64url' }),
    })
    if (response.status === 413) throw new CheckError('too_large')
    if (response.status === 429) throw new CheckError('rate_limited')
    if (!response.ok || !response.body) throw new CheckError('server')
    for await (const event of readEvents(response.body)) {
      onEvent(event)
      if (event.event === 'result') return event.result
    }
    throw new CheckError('network') // The connection closed before the result.
  } catch (error) {
    if (error instanceof CheckError || signal.aborted) throw error
    throw new CheckError('network')
  }
}

export async function fetchPacks(signal: AbortSignal): Promise<PackInfo[]> {
  const response = await fetch('/api/packs', { signal })
  if (!response.ok) throw new CheckError('server')
  return (await response.json()) as PackInfo[]
}
