import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'

const TOOL = 'https://herramientaconsultayreporta.condusef.gob.mx'

// A Mexican number as people write it: +52, the old mobile 1, and 10 digits in groups.
// The digit guards keep it from matching inside a card number or a CLABE.
const WRITTEN = /(?<![\d+])(?:\+?52[\s.-]?(?:1[\s.-]?)?)?\(?\d{2,3}\)?[\s.-]?\d{3,4}[\s.-]?\d{4}(?!\d)/g

/** The 10 national digits of a Mexican number, or null when it is not one. */
export function mexicanNumber(written: string): string | null {
  const plus = written.trim().startsWith('+')
  const digits = written.replace(/\D/g, '')
  if (digits.length === 10 && !plus) return digits
  if (digits.length === 12 && digits.startsWith('52')) return digits.slice(2)
  if (digits.length === 13 && digits.startsWith('521')) return digits.slice(3)
  return null
}

/** The first Mexican number in a message. */
export function findMexicanNumber(text: string): string | null {
  for (const [match] of text.matchAll(WRITTEN)) {
    const number = mexicanNumber(match)
    if (number) return number
  }
  return null
}

// Mexico City, Guadalajara and Monterrey use 2-digit area codes; the rest use 3.
const show = (number: string) =>
  /^(55|56|33|81)/.test(number)
    ? `${number.slice(0, 2)} ${number.slice(2, 6)} ${number.slice(6)}`
    : `${number.slice(0, 3)} ${number.slice(3, 6)} ${number.slice(6)}`

/**
 * CONDUSEF keeps public reports of numbers used for fraud. Its lookup has no public API,
 * so this sends nothing: it gives the person the official links, with the number ready.
 */
const validator: Validator = {
  id: 'mx.condusef_phone',
  async run({ input, type, locale }): Promise<Finding> {
    const number = type === 'phone' ? mexicanNumber(input) : findMexicanNumber(input)
    if (!number) {
      return {
        status: 'no_data', risk: null, confidence: 0, quiet: true,
        title: pick(locale, 'Sin teléfonos de México', 'No Mexican phone numbers'),
        detail: pick(locale, 'No encontramos un número de México que consultar.', 'We found no Mexican number to look up.'),
      }
    }
    const shown = show(number)
    return {
      status: 'no_data', risk: null, confidence: 0, info: true,
      title: pick(locale, `Consulta el ${shown} en CONDUSEF`, `Look up ${shown} at CONDUSEF`),
      detail: pick(
        locale,
        `CONDUSEF muestra si un número tiene reportes de fraude o de llamadas sospechosas. Escribe ${number} en su herramienta oficial. Si te contactaron desde ese número para pedirte dinero o datos, puedes reportarlo ahí mismo.`,
        `CONDUSEF, Mexico's financial consumer agency, shows whether a number has reports of fraud or suspicious calls. Enter ${number} in its official tool. If someone used it to ask you for money or data, you can report it there too.`,
      ),
      links: [
        { label: pick(locale, 'Consultar en CONDUSEF', 'Look it up at CONDUSEF'), url: `${TOOL}/consultar-numero` },
        { label: pick(locale, 'Reportar en CONDUSEF', 'Report it to CONDUSEF'), url: `${TOOL}/reportar-numero?${new URLSearchParams({ phone_number: number })}` },
      ],
    }
  },
}

export default validator
