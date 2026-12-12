import type { Finding, Validator } from '../engine/types.ts'
import { backendRpc, type Rpc } from './backend.ts'
import { pick } from './i18n.ts'
import { reportTarget } from './shared-platforms.ts'

/** From this many people a report alone reaches caution. Fewer only add to other signals. */
export const MANY_REPORTS = 3

const people = (count: number, locale: 'es' | 'en') =>
  locale === 'es' ? (count === 1 ? '1 persona reportó' : `${count} personas reportaron`) : count === 1 ? '1 person reported' : `${count} people reported`

export function createReportsValidator(rpc: () => Rpc | undefined = backendRpc): Validator {
  return {
    id: 'global.community_reports',
    async run({ url, locale, protectedDomains }): Promise<Finding> {
      const found = url ? reportTarget(url) : null
      const client = rpc()
      if (!found || !client) {
        return {
          status: 'no_data', risk: null, confidence: 0,
          title: pick(locale, 'Sin reportes que consultar', 'No reports to look up'),
          detail: found
            ? pick(locale, 'Los reportes no están disponibles en este servidor.', 'Reports are not available on this server.')
            : pick(
                locale,
                'Este link no dice de qué página o perfil es (un link para compartir o acortado). Para ver sus reportes, pega el link del perfil o de la página.',
                'This link does not say which page or profile it is (a share link or a short link). To see its reports, paste the link of the profile or the page.',
              ),
        }
      }
      const { target, kind } = found
      const social = kind === 'social'
      const { data, error } = await client('report_count', { target })
      if (error || typeof data !== 'number') throw new Error(`report_count failed: ${JSON.stringify(error).slice(0, 200)}`)

      if (data === 0) {
        return {
          status: 'ok', risk: 0, confidence: 0.2,
          title: social ? pick(locale, 'Nadie ha reportado esta cuenta', 'Nobody has reported this account') : pick(locale, 'Nadie lo ha reportado', 'Nobody has reported it'),
          detail: pick(locale, 'Ninguna persona con cuenta lo ha reportado en los últimos 6 meses.', 'No signed-in person has reported it in the last 6 months.'),
        }
      }
      // A competitor could report an official site or a verified store: those reports wait for review.
      if (!social && protectedDomains.includes(target)) {
        return {
          status: 'ok', risk: 0, confidence: 0,
          title: pick(locale, 'Reportes en revisión', 'Reports under review'),
          detail: pick(
            locale,
            `${people(data, 'es')} este sitio, pero es de una marca o tienda verificada. Revisamos esos reportes antes de tomarlos en cuenta.`,
            `${people(data, 'en')} this site, but it belongs to a brand or verified store. We review those reports before counting them.`,
          ),
        }
      }
      const many = data >= MANY_REPORTS
      return {
        status: 'ok',
        risk: many ? 0.75 : 0.5,
        confidence: many ? 0.8 : 0.5,
        title: social
          ? pick(locale, `${people(data, 'es')} esta cuenta`, `${people(data, 'en')} this account`)
          : pick(locale, `${people(data, 'es')} este sitio`, `${people(data, 'en')} this site`),
        detail: pick(
          locale,
          'Son personas con cuenta en ScamRadar, en los últimos 6 meses. Cada cuenta cuenta una sola vez.',
          'They are people with a ScamRadar account, in the last 6 months. Each account counts once.',
        ),
      }
    },
  }
}
