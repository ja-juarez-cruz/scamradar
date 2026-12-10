import { parse } from 'tldts'
import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'
import { lookupRegistration } from '../../../lib/rdap.ts'
import { isSharedPlatform } from '../../../lib/shared-platforms.ts'

const DAY = 86_400_000

export function riskForAge(days: number): number {
  if (days < 30) return 0.9
  if (days < 90) return 0.7
  if (days < 180) return 0.5
  if (days < 365) return 0.3
  return days < 730 ? 0.1 : 0
}

const noData = (title: string, detail: string): Finding => ({ status: 'no_data', risk: null, confidence: 0, title, detail })

const validator: Validator = {
  id: 'global.domain_age',
  async run({ url, locale, signal }) {
    const domain = url && parse(url.hostname).domain
    if (!domain) {
      return noData(
        pick(locale, 'El enlace no usa un dominio', 'The link does not use a domain'),
        pick(locale, 'No hay una fecha de registro que consultar.', 'There is no registration date to look up.'),
      )
    }
    if (isSharedPlatform(url.hostname)) {
      return noData(
        pick(locale, 'Está en una plataforma compartida', 'It is on a shared platform'),
        pick(locale, 'La antigüedad del sitio no dice nada de quien publicó el enlace.', 'The age of the site says nothing about who posted the link.'),
      )
    }

    const registration = await lookupRegistration(domain, signal)
    if (registration.kind === 'not_found') {
      return noData(
        pick(locale, 'El dominio no aparece en el registro', 'The domain is not in the registry'),
        pick(locale, 'Puede estar mal escrito o ya no existir.', 'It may be misspelled or no longer exist.'),
      )
    }
    if (registration.kind !== 'registered') {
      return noData(
        pick(locale, 'No se pudo saber la antigüedad', 'Could not find out its age'),
        pick(locale, 'El registro de este tipo de dominio no publica la fecha.', 'The registry for this kind of domain does not publish the date.'),
      )
    }

    const days = Math.max(0, Math.floor((Date.now() - registration.on.getTime()) / DAY))
    const years = Math.floor(days / 365)
    const age =
      years >= 1
        ? pick(locale, years === 1 ? '1 año' : `${years} años`, years === 1 ? '1 year' : `${years} years`)
        : pick(locale, days === 1 ? '1 día' : `${days} días`, days === 1 ? '1 day' : `${days} days`)
    return {
      status: 'ok',
      risk: riskForAge(days),
      confidence: 0.95,
      title: pick(locale, `Dominio creado hace ${age}`, `Domain created ${age} ago`),
      detail:
        days < 365
          ? pick(locale, 'Muchas tiendas falsas usan dominios recién creados.', 'Many fake stores use newly created domains.')
          : pick(locale, 'No es un dominio recién creado.', 'It is not a newly created domain.'),
    }
  },
}

export default validator
