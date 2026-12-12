import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { stream } from 'hono/streaming'
import { registry } from './engine/registry.ts'
import { runCheck } from './engine/runner.ts'
import type { Context } from 'hono'
import type { CheckEvent, ImageReading, Locale, PackInfo, PendingCheck, Signal } from './engine/types.ts'
import { readAdImage, isAiConfigured } from './lib/ai.ts'
import { takeAiCall } from './lib/ai-quota.ts'
import { checkSummary } from './lib/check-log.ts'
import { imageType, takeImageCall, verifyUser } from './lib/image-access.ts'
import { radarVotes } from './lib/radar-votes.ts'
import { clientKey, RateLimiter } from './lib/rate-limit.ts'
import { checkClaim, loadClaim } from './lib/store-claims.ts'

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
      flag: manifest.flag,
      officialSites: officialDomains.map(({ name, domains, urls = [] }) => `${name}: ${[...domains, ...urls].join(', ')}`),
      links: afterFraud.flatMap(({ title, url }) => (url ? [{ title, url }] : [])),
    })),
  ),
)

/** Replaceable in tests. */
export const votesService = { load: () => radarVotes() }

// Which countries people asked for, so visitors see their request counts.
app.get('/api/radar-votes', async (c) => {
  try {
    c.header('cache-control', 'public, max-age=300')
    return c.json(await votesService.load())
  } catch (error) {
    console.error(JSON.stringify({ event: 'radar_votes_failed', error: error instanceof Error ? error.message : 'unknown' }))
    c.header('cache-control', 'no-store')
    return c.json({ error: 'unavailable' }, 503)
  }
})

const tooLarge = { error: 'too_large', message: 'El texto es demasiado largo.' }

// Runs before the body is read, so a rejected request costs almost nothing.
const limitPerPerson = async (c: Context, next: () => Promise<void>) => {
  const wait = checkLimiter.take(clientKey(c.req.header('cloudfront-viewer-address')))
  if (wait === 0) return next()
  c.header('retry-after', String(wait))
  c.header('cache-control', 'no-store')
  return c.json({ error: 'rate_limited', message: 'Hiciste muchas revisiones seguidas. Espera unos segundos.' }, 429)
}
app.use('/api/check', limitPerPerson)
app.use('/api/check-image', limitPerPerson)

app.post('/api/check', bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => c.json(tooLarge, 413) }), async (c) => {
  const request = readRequest(await c.req.json().catch(() => null))
  if (!request) {
    return c.json({ error: 'invalid_request', message: `Pega un link, teléfono o texto de hasta ${MAX_INPUT_CHARS} caracteres.` }, 400)
  }
  return respond(c, request)
})

/** Runs the check, as one JSON answer or as a stream of one event per line. */
async function respond(c: Context, request: CheckRequest, image?: ImageReading) {
  c.header('cache-control', 'no-store')
  const started = Date.now()
  const finished = new Map<string, number>()
  const options = { ...request, image, registry, signal: c.req.raw.signal }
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
}

const MAX_IMAGE_BYTES = 1_500_000

/** What the screenshot route uses, replaceable in tests. */
export const imageService = { verifyUser, takeImageCall, takeAiCall: () => takeAiCall(), configured: isAiConfigured, read: readAdImage }

const refuse = (c: Context, status: 400 | 401 | 403 | 404 | 429 | 502 | 503, error: string, message: string) => {
  c.header('cache-control', 'no-store')
  return c.json({ error, message }, status)
}

/**
 * A screenshot of an ad. Each one costs a Bedrock call, so it needs a signed-in person, and
 * each gets IMAGES_PER_DAY. The image is read and dropped: it is never stored or logged.
 */
app.post('/api/check-image', bodyLimit({ maxSize: 2_200_000, onError: (c) => c.json(tooLarge, 413) }), async (c) => {
  const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const user = token ? await imageService.verifyUser(token) : null
  if (!user) return refuse(c, 401, 'sign_in_required', 'Entra a tu cuenta para revisar capturas.')
  if (user === 'alias') return refuse(c, 403, 'alias_email', 'Usa una cuenta con un correo sin alias (+) para revisar capturas.')

  const body = (await c.req.json().catch(() => null)) as Record<string, unknown> | null
  const packs = Array.isArray(body?.packs) && body.packs.every((id) => typeof id === 'string') ? (body.packs as string[]) : []
  const locale: Locale = body?.locale === 'en' ? 'en' : 'es'
  const bytes = typeof body?.image === 'string' ? new Uint8Array(Buffer.from(body.image, 'base64')) : new Uint8Array()
  const mediaType = bytes.length <= MAX_IMAGE_BYTES ? imageType(bytes) : null
  if (!mediaType) return refuse(c, 400, 'invalid_image', 'Sube una imagen JPG, PNG o WebP de hasta 1.5 MB.')
  if (!imageService.configured()) return refuse(c, 503, 'ai_unavailable', 'El análisis de capturas no está disponible.')

  const quota = await imageService.takeImageCall(user)
  if (quota === 'unavailable') return refuse(c, 503, 'ai_unavailable', 'No pudimos revisar capturas ahora.')
  c.header('x-images-left', String(quota.left))
  if (!quota.allowed) return refuse(c, 429, 'image_limit', 'Ya usaste tus capturas de hoy.')
  if ((await imageService.takeAiCall()) !== 'allowed') return refuse(c, 503, 'ai_unavailable', 'Llegamos al límite de análisis de hoy.')

  const hints = [...registry.values()].filter(({ manifest }) => manifest.always || packs.includes(manifest.pack_id)).flatMap(({ aiHints }) => aiHints)
  let reading: ImageReading
  try {
    reading = await imageService.read({ image: bytes, mediaType, locale, hints, signal: AbortSignal.any([c.req.raw.signal, AbortSignal.timeout(25_000)]) })
  } catch (error) {
    console.error(JSON.stringify({ event: 'image_failed', error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }))
    return refuse(c, 502, 'ai_failed', 'No pudimos leer la captura. Intenta de nuevo.')
  }
  return respond(c, { input: reading.text, packs, locale }, reading)
})

/** Replaceable in tests. */
export const storeService = { verifyUser, loadClaim, checkClaim }
/** Each check reaches the store's site: 5 in a row per person, then one a minute. */
export const storeLimiter = new RateLimiter({ burst: 5, refillMs: 60_000 })

// A store owner asks whether their claim's code is published. Only the claim's owner can check it.
app.post('/api/store-check', bodyLimit({ maxSize: 1_024, onError: (c) => c.json(tooLarge, 413) }), async (c) => {
  const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '') ?? ''
  const user = token ? await storeService.verifyUser(token) : null
  if (!user) return refuse(c, 401, 'sign_in_required', 'Entra a tu cuenta para verificar tu tienda.')
  if (user === 'alias') return refuse(c, 403, 'alias_email', 'Usa una cuenta con un correo sin alias (+) para verificar tu tienda.')
  const wait = storeLimiter.take(user)
  if (wait > 0) {
    c.header('retry-after', String(wait))
    return refuse(c, 429, 'rate_limited', 'Espera un minuto antes de comprobar de nuevo.')
  }
  const body = (await c.req.json().catch(() => null)) as { id?: unknown } | null
  const id = typeof body?.id === 'number' && Number.isSafeInteger(body.id) && body.id > 0 ? body.id : null
  if (!id) return refuse(c, 400, 'invalid_claim', 'Falta la solicitud que quieres comprobar.')
  const claim = await storeService.loadClaim(token, id)
  if (!claim) return refuse(c, 404, 'claim_not_found', 'No encontramos esa solicitud.')
  c.header('cache-control', 'no-store')
  return c.json(await storeService.checkClaim(claim, user))
})

app.notFound((c) => c.json({ error: 'not_found', message: 'No existe esa ruta.' }, 404))
app.onError((error, c) => {
  console.error(JSON.stringify({ event: 'request_failed', path: c.req.path, error: error.message }))
  return c.json({ error: 'internal', message: 'Algo falló de nuestro lado. Intenta de nuevo.' }, 500)
})
