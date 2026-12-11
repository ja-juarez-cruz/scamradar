import { parse } from 'tldts'
import type { Finding, Locale, Validator, VerifiedStore } from '../engine/types.ts'
import { pick } from './i18n.ts'

const MONTHS: Record<Locale, string[]> = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
}
const monthYear = (date: string, locale: Locale) => `${MONTHS[locale][Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`

/** "Verified" says who controls the site, never that every purchase is safe. */
export function createVerifiedStoreValidator(id: string, radar: { es: string; en: string }, stores: VerifiedStore[]): Validator {
  return {
    id,
    async run({ url, locale }): Promise<Finding> {
      const domain = url && parse(url.hostname).domain
      const store = domain ? stores.find(({ domains }) => domains.includes(domain)) : undefined
      if (!store) {
        return {
          status: 'no_data', risk: null, confidence: 0, quiet: true,
          title: pick(locale, 'No es una tienda verificada', 'Not a verified store'),
          detail: pick(locale, 'La mayoría de las tiendas reales todavía no están en la lista.', 'Most real stores are not on the list yet.'),
        }
      }
      return {
        status: 'ok', risk: 0, confidence: 0.95,
        title: pick(locale, `Tienda verificada por ${radar.es}`, `Store verified by ${radar.en}`),
        detail: pick(
          locale,
          `En ${monthYear(store.verified_on, 'es')} comprobamos que ${store.name} controla este sitio. Aun así, revisa cada compra.`,
          `In ${monthYear(store.verified_on, 'en')} we confirmed that ${store.name} controls this site. Still, check each purchase.`,
        ),
      }
    },
  }
}
