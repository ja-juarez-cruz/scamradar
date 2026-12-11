import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { stream } from 'hono/streaming'
import { registry } from './engine/registry.ts'
import { runCheck } from './engine/runner.ts'
import type { CheckEvent, Locale, PackInfo, PendingCheck, Signal } from './engine/types.ts'
import { checkSummary } from './lib/check-log.ts'
import { clientKey, RateLimiter } from './lib/rate-limit.ts'

const MAX_INPUT_CHARS = 5_000
const MAX_BODY_BYTES = 64 * 1024

/** 20 checks in a row, then one every 3 seconds. Phones on one mobile network can share an address. */
export const checkLimiter = new RateLimiter({ burst: 20, refillMs: 3_000 })

interface CheckRequest {
  input: string
  packs: string[]
  locale: Locale
}

/**
 * The browser sends `input` as base64url: the managed firewall can reject a body that
 * contains the suspicious links people want to check.
 */
function readRequest(body: unknown): CheckRequest | null {
  if (typeof body !== 'object' || body === null) return null
  const { input, encoding, packs = [], locale } = body as Record<string, unknown>
  if (typeof input !== 'string' || !Array.isArray(packs) || !packs.every((id) => typeof id === 'string')) return null
  const text = encoding === 'base64url' ? Buffer.from(input, 'base64url').toString('utf8') : input
  if (!text.trim() || text.length > MAX_INPUT_CHARS) return null
  return { input: text, packs, locale: locale === 'en' ? 'en' : 'es' }
}

export const app = new Hono()

// Must not touch Postgres: an uptime monitor calls it, and would keep the database awake.
app.get('/api/health', (c) => c.json({ status: 'ok' }))

app.get('/api/packs', (c) =>
  c.json(
    [...registry.values()].map(({ manifest, validators, brands, afterFraud, verifiedStores, officialDomains }): PackInfo => ({
      id: manifest.pack_id,
      name: manifest.name,
      version: manifest.version,
      status: manifest.status,
      always: manifest.always === true,
      validators: validators.map(({ id, label }) => ({ id, label })),
      brands: brands.map(({ name }) => name),
      verifiedStores: verifiedStores.map(({ name }) => name),
      officialSites: officialDomains.map(({ name, domains, urls = [] }) => `${name}: ${[...domains, ...urls].join(', ')}`),
      links: afterFraud.flatMap(({ title, url }) => (url ? [{ title, url }] : [])),
    })),
  ),
)

const tooLarge = { error: 'too_large', message: 'El texto es demasiado largo.' }

// Runs before the body is read, so a rejected request costs almost nothing.
app.use('/api/check', async (c, next) => {
  const wait = checkLimiter.take(clientKey(c.req.header('cloudfront-viewer-address')))
  if (wait === 0) return next()
  c.header('retry-after', String(wait))
  c.header('cache-control', 'no-store')
  return c.json({ error: 'rate_limited', message: 'Hiciste muchas revisiones seguidas. Espera unos segundos.' }, 429)
})

app.post('/api/check', bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json(tooLarge, 413) }), async (c) => {
  const request = readRequest(await c.req.json().catch(() => null))
  if (!request) {
    return c.json({ error: 'invalid_request', message: `Pega un link, teléfono o texto de hasta ${MAX_INPUT_CHARS} caracteres.` }, 400)
  }
  c.header('cache-control', 'no-store')
  const started = Date.now()
  const finished = new Map<string, number>()
  const options = { ...request, registry, signal: c.req.raw.signal }
  const check = async (onSignal?: (signal: Signal) => Promise<void>, onStart?: (checks: PendingCheck[]) => Promise<void>) => {
    const result = await runCheck({
      ...options,
      onStart,
      onSignal: async (signal) => {
        finished.set(signal.validatorId, Date.now() - started)
        await onSignal?.(signal)
      },
    })
    console.log(JSON.stringify(checkSummary(result, finished, Date.now() - started, request.locale)))
    return result
  }

  if (!c.req.header('accept')?.includes('application/x-ndjson')) return c.json(await check())

  // One JSON object per line, sent as each validator finishes.
  c.header('content-type', 'application/x-ndjson; charset=utf-8')
  return stream(c, async (out) => {
    const send = async (event: CheckEvent) => {
      await out.write(`${JSON.stringify(event)}\n`)
    }
    const result = await check(
      (signal) => send({ event: 'signal', signal }),
      (checks) => send({ event: 'start', checks }),
    )
    await send({ event: 'result', result })
  })
})

app.notFound((c) => c.json({ error: 'not_found', message: 'No existe esa ruta.' }, 404))
app.onError((error, c) => {
  console.error(JSON.stringify({ event: 'request_failed', path: c.req.path, error: error.message }))
  return c.json({ error: 'internal', message: 'Algo falló de nuestro lado. Intenta de nuevo.' }, 500)
})
