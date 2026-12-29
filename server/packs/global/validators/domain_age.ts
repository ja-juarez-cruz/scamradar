import { resolveNs } from 'node:dns/promises'
import { parse } from 'tldts'
import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'
import { lookupRegistration, type Registration } from '../../../lib/rdap.ts'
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

/** Whether the domain has name servers. Any answer but "no such domain" counts as yes. */
export async function hasNameServers(domain: string): Promise<boolean> {
  try {
    return (await resolveNs(domain)).length > 0
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    return !(code === 'ENOTFOUND' || code === 'ENODATA')
  }
}

export function createDomainAgeValidator(hasDns: (domain: string) => Promise<boolean> = hasNameServers): Validator {
  return {
    id: 'global.domain_age',
    async run({ url, locale, signal }) {
      const host = url && parse(url.hostname)
      // An IP has no registration date: global.ip_address explains that link instead.
      if (host?.isIp) return { ...noData('', ''), quiet: true }
      const domain = host?.domain
      if (!url || !domain) {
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

      let registration: Registration
      try {
        registration = await lookupRegistration(domain, signal)
      } catch (error) {
        // A busy registry (some answer 429 to shared cloud addresses) still leaves DNS, which
        // can tell that a domain does not exist. If it does exist, its age stays unknown.
        if (signal.aborted || (await hasDns(domain))) throw error
        registration = { kind: 'unsupported' }
      }
      // The registry (when it publishes one) and DNS both say it does not exist: nobody can
      // be paid there, yet a message sends people to it. Often it was taken down after scamming.
      // Registries without RDAP, such as .mx, are checked by DNS alone.
      const missing = registration.kind !== 'registered' && registration.kind !== 'no_date' && !(await hasDns(domain))
      if (registration.kind === 'not_found' || missing) {
        if (missing) {
          return {
            status: 'ok', risk: 0.9, confidence: 0.8,
            title: pick(locale, 'El dominio no existe', 'The domain does not exist'),
            detail: pick(
              locale,
              'No está registrado ni tiene servidores. Pasa con sitios de estafa que ya dieron de baja, o con direcciones escritas para parecerse a otra.',
              'It is not registered and has no servers. That happens with scam sites already taken down, or with addresses written to look like another.',
            ),
          }
        }
        return noData(
          pick(locale, 'El dominio no aparece en el registro', 'The domain is not in the registry'),
          pick(locale, 'Aunque sí responde. Puede ser muy reciente: revisa con cuidado.', 'Yet it answers. It may be very new: check carefully.'),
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
}

export default createDomainAgeValidator()
