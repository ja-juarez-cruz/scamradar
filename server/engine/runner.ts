import { isListed } from '../lib/official-sites.ts'
import { reportTarget, siteTarget } from '../lib/shared-platforms.ts'
import { pick } from '../lib/i18n.ts'
import { parseInput, suggestPacks } from './input.ts'
import { computeLevel, computeScore, type ScoredSignal } from './scoring.ts'
import type { CheckContext, CheckResult, Finding, ImageReading, Level, Locale, Pack, PendingCheck, Signal } from './types.ts'

export const VALIDATOR_TIMEOUT_MS = 5_000

export interface CheckOptions {
  input: string
  packs: string[]
  locale: Locale
  registry: Map<string, Pack>
  /** Aborts every validator, for example when the user closes the page. */
  signal?: AbortSignal
  timeoutMs?: number
  onStart?: (checks: PendingCheck[]) => void | Promise<void>
  /** Called as each validator finishes, in finishing order. */
  onSignal?: (signal: Signal) => void | Promise<void>
  /** A screenshot already read by the AI: it is checked as its text and its first link. */
  image?: ImageReading
}

const HEADLINES: Record<Level, { es: string; en: string }> = {
  high: { es: 'No pagues todavía', en: 'Don’t pay yet' },
  caution: { es: 'Verifica antes de pagar', en: 'Verify before you pay' },
  low: { es: 'Sin alertas importantes', en: 'No major warning signs' },
  inconclusive: { es: 'No hay datos suficientes', en: 'Not enough data' },
}

/** Runs one validator so that it can never throw or hang the whole check. */
async function runSafely(
  run: (ctx: CheckContext) => Promise<Finding>,
  id: string,
  ctx: Omit<CheckContext, 'signal'>,
  timeoutMs: number,
  outer?: AbortSignal,
): Promise<Finding> {
  const controller = new AbortController()
  const abort = () => controller.abort()
  const timer = setTimeout(abort, timeoutMs)
  outer?.addEventListener('abort', abort, { once: true })
  if (outer?.aborted) abort()

  try {
    const aborted = new Promise<never>((_, reject) => {
      const fail = () => reject(new Error('aborted or timed out'))
      if (controller.signal.aborted) fail()
      else controller.signal.addEventListener('abort', fail, { once: true })
    })
    return await Promise.race([run({ ...ctx, signal: controller.signal }), aborted])
  } catch (error) {
    // The input is private: log what failed, never what the user pasted.
    if (!outer?.aborted) {
      console.error(JSON.stringify({ event: 'validator_failed', id, error: error instanceof Error ? error.message : 'unknown' }))
    }
    return {
      status: 'error',
      risk: null,
      confidence: 0,
      title: pick(ctx.locale, 'Revisión no disponible', 'Check unavailable'),
      detail: pick(ctx.locale, 'Esta fuente no respondió. El resultado usa las demás.', 'This source did not respond. The result uses the others.'),
    }
  } finally {
    clearTimeout(timer)
    outer?.removeEventListener('abort', abort)
  }
}

/** The words of the screenshot are its input; its first readable link is checked like any other. */
function fromImage(reading: ImageReading) {
  const url = reading.links.map((link) => parseInput(link).url).find((found) => found !== undefined)
  return { input: reading.text, type: 'image' as const, url }
}

export async function runCheck(options: CheckOptions): Promise<CheckResult> {
  const { locale, registry, signal: outer, timeoutMs = VALIDATOR_TIMEOUT_MS } = options
  const parsed = options.image ? fromImage(options.image) : parseInput(options.input)
  // A screenshot costs one of the person's daily checks, so instead of suggesting a radar
  // and checking it again, it gets the radars it suggests at once.
  const chosen = options.image ? [...new Set([...options.packs, ...suggestPacks(parsed, registry.values())])] : options.packs
  const active = [...registry.values()].filter(
    ({ manifest }) => manifest.always || chosen.includes(manifest.pack_id),
  )

  const hints = active.flatMap(({ aiHints }) => aiHints)
  const protectedDomains = active.flatMap(({ brands, verifiedStores, officialDomains }) => [...brands, ...verifiedStores, ...officialDomains].flatMap(({ domains }) => domains))
  const jobs = active.flatMap((pack) =>
    pack.validators
      .filter(({ inputs }) => inputs.includes(parsed.type) || (parsed.url !== undefined && inputs.includes('url')))
      .map((validator) => ({ validator, pack: pack.manifest.pack_id, always: pack.manifest.always === true })),
  )
  await options.onStart?.(jobs.map(({ validator, pack }) => ({ id: validator.id, pack, label: validator.label[locale] })))

  const results = await Promise.all(
    jobs.map(async ({ validator, pack, always }) => {
      const finding = await runSafely(validator.run, validator.id, { ...parsed, locale, hints, protectedDomains, image: options.image }, validator.timeout_ms ?? timeoutMs, outer)
      const signal: Signal = { validatorId: validator.id, pack, ...finding }
      await options.onSignal?.(signal)
      const scored: ScoredSignal = { signal, weight: validator.weight, inputs: validator.inputs }
      return { scored, always }
    }),
  )

  const scored = results.map((result) => result.scored)
  const score = computeScore(scored)
  const level = computeLevel(score, scored, parsed.type)
  return {
    input: parsed.input,
    inputType: parsed.type,
    packs: active.map(({ manifest }) => manifest.pack_id),
    suggestedPacks: suggestPacks(parsed, registry.values()),
    score,
    level,
    scoreGlobalOnly: computeScore(results.filter((result) => result.always).map((result) => result.scored)),
    headline: pick(locale, HEADLINES[level].es, HEADLINES[level].en),
    signals: scored.map(({ signal }) => signal),
    afterFraud: active.flatMap(({ afterFraud }) =>
      afterFraud.map(({ title, detail, url, phone }) => ({ title: title[locale], detail: detail[locale], url, phone })),
    ),
    degraded: scored.some(({ signal }) => signal.status === 'error'),
    reportable: (parsed.url && reportTarget(parsed.url)) || null,
    link: parsed.url ? `${parsed.url.origin}${parsed.url.pathname}`.slice(0, 2048) : null,
    proposable:
      parsed.type === 'url' && parsed.url && level === 'low' && score === 0 && siteTarget(parsed.url.hostname) !== null
        ? active.filter((pack) => !pack.manifest.always && !isListed(parsed.url!, pack)).map(({ manifest }) => manifest.pack_id)
        : [],
  }
}
