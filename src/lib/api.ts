import type { CheckEvent, CheckResult, Locale, PackInfo } from '../../server/engine/types.ts'

export type CheckErrorCode = 'network' | 'too_large' | 'rate_limited' | 'server' | 'sign_in_required' | 'image_limit' | 'invalid_image' | 'ai_unavailable' | 'ai_failed' | 'alias_email'

const IMAGE_ERRORS = new Set<string>(['sign_in_required', 'image_limit', 'invalid_image', 'ai_unavailable', 'ai_failed', 'alias_email'])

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
  /** A screenshot as base64 JPEG: sent to /api/check-image with the person's token. */
  image?: string
}

/** The stream's events, plus how many screenshots the person has left today. */
export type ClientEvent = CheckEvent | { event: 'images_left'; left: number }

export async function check(
  request: CheckRequest,
  signal: AbortSignal,
  onEvent: (event: ClientEvent) => void,
  token?: () => Promise<string | null>,
): Promise<CheckResult> {
  try {
    const { image, ...rest } = request
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/x-ndjson' }
    if (image) {
      const bearer = await token?.()
      if (!bearer) throw new CheckError('sign_in_required')
      headers.authorization = `Bearer ${bearer}`
    }
    const response = await fetch(image ? '/api/check-image' : '/api/check', {
      method: 'POST',
      signal,
      headers,
      body: JSON.stringify(image ? { image, packs: rest.packs, locale: rest.locale } : { ...rest, input: encodeInput(rest.input), encoding: 'base64url' }),
    })
    const left = response.headers.get('x-images-left')
    if (left !== null) onEvent({ event: 'images_left', left: Number(left) })
    if (!response.ok && image) {
      const code = ((await response.json().catch(() => ({}))) as { error?: string }).error ?? ''
      if (IMAGE_ERRORS.has(code)) throw new CheckError(code as CheckErrorCode)
    }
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

export interface RadarVote {
  country: string
  people: number
}

export async function fetchRadarVotes(signal: AbortSignal): Promise<RadarVote[]> {
  const response = await fetch('/api/radar-votes', { signal })
  if (!response.ok) throw new CheckError('server')
  return (await response.json()) as RadarVote[]
}
