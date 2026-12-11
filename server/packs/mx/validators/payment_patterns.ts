import type { Finding, Locale, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'

interface Pattern {
  /** Matched against lowercase text without accents. */
  test: (text: string) => string | undefined
  risk: number
  title: (found: string, locale: Locale) => string
  also: (found: string, locale: Locale) => string
}

const first = (text: string, expression: RegExp) => expression.exec(text)?.[0]

const PATTERNS: Pattern[] = [
  {
    // OXXO is a normal way to pay a store; a deposit to a card number is a payment to a person.
    test: (text) =>
      first(text, /\b(deposit\w*|pag\w*|transfier\w*|transferenc\w*)\b[^.\n]{0,40}\b(en|al|por|a)\s+(un\s+)?oxxo\b|\boxxo\b[^.\n]{0,40}\b(deposit\w*|tarjeta)\b/),
    risk: 0.5,
    title: (_, locale) => pick(locale, 'Pide un depósito en OXXO', 'It asks for an OXXO deposit'),
    also: (_, locale) => pick(locale, 'depósito en OXXO', 'an OXXO deposit'),
  },
  {
    test: (text) =>
      first(text, /\bretiro sin tarjeta\b|\b(deposit\w*|transfier\w*|transferenc\w*|spei)\b[^.\n]{0,40}\b(tarjeta|clabe|cuenta personal|mi cuenta|a mi nombre)\b/),
    risk: 0.5,
    title: (_, locale) => pick(locale, 'Pide pagar a una persona', 'It asks you to pay a person'),
    also: (_, locale) => pick(locale, 'pago a una tarjeta o cuenta personal', 'payment to a personal card or account'),
  },
  {
    test: (text) => {
      const discount = /(?:-\s?)?\b([5-9]\d)\s?%\s?(?:de\s+)?(?:descuento|off|menos|rebaja)|\b(?:descuento|rebaja)s?\s+(?:de(?:l)?\s+)?([5-9]\d)\s?%/.exec(text)
      return discount ? `${discount[1] ?? discount[2]}%` : undefined
    },
    risk: 0.3,
    title: (found, locale) => pick(locale, `Ofrece ${found} de descuento`, `It offers ${found} off`),
    also: (found, locale) => pick(locale, `descuento de ${found}`, `${found} off`),
  },
  {
    test: (text) =>
      first(text, /\bsolo (por )?hoy\b|\bhoy mismo\b|\bultimas? (horas|piezas|unidades|oportunidad)\b|\bantes de (las|que) \d|\bquedan (pocas|solo|\d+)\b|\boferta (relampago|por tiempo limitado)\b/),
    risk: 0.2,
    title: (_, locale) => pick(locale, 'Presiona para pagar rápido', 'It pressures you to pay fast'),
    also: (_, locale) => pick(locale, 'presión de tiempo', 'time pressure'),
  },
]

const normalize = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ')

const validator: Validator = {
  id: 'mx.payment_patterns',
  async run({ input, locale }): Promise<Finding> {
    const text = normalize(input)
    const found = PATTERNS.flatMap((pattern) => {
      const match = pattern.test(text)
      return match ? [{ pattern, match }] : []
    }).sort((a, b) => b.pattern.risk - a.pattern.risk)

    if (found.length === 0) {
      // Finding nothing proves little: many scams are polite and calm.
      return {
        status: 'ok', risk: 0, confidence: 0.3,
        title: pick(locale, 'No pide pagos riesgosos conocidos', 'No known risky payment requests'),
        detail: pick(locale, 'No menciona depósitos en OXXO, pagos a personas ni descuentos extremos.', 'It does not mention OXXO deposits, payments to people or extreme discounts.'),
      }
    }

    const [main, ...rest] = found
    const others = rest.map(({ pattern, match }) => pattern.also(match, locale))
    const safety = found.some(({ pattern }) => pattern.risk >= 0.5)
      ? pick(locale, 'Un depósito a una persona casi nunca se puede recuperar.', 'A deposit to a person can almost never be recovered.')
      : pick(locale, 'Las tiendas reales rara vez presionan así.', 'Real stores rarely pressure people like this.')
    return {
      status: 'ok',
      risk: 1 - found.reduce((rest, { pattern }) => rest * (1 - pattern.risk), 1),
      confidence: 0.8,
      title: main.pattern.title(main.match, locale),
      detail: others.length ? `${pick(locale, 'También', 'Also')}: ${others.join(', ')}. ${safety}` : safety,
    }
  },
}

export default validator
