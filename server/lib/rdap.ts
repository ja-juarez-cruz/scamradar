import { TtlCache } from './cache.ts'

const HOUR = 3_600_000
const BOOTSTRAP_URL = 'https://data.iana.org/rdap/dns.json'

const servers = new TtlCache<Map<string, string>>(24 * HOUR, 1)
const registrations = new TtlCache<Registration>(6 * HOUR)

export type Registration =
  | { kind: 'registered'; on: Date }
  /** The registry has no such domain, its TLD has no RDAP, or it hides the date. */
  | { kind: 'not_found' | 'unsupported' | 'no_date' }

async function loadServers(signal: AbortSignal): Promise<Map<string, string>> {
  const response = await fetch(BOOTSTRAP_URL, { signal })
  if (!response.ok) throw new Error(`IANA bootstrap answered ${response.status}`)
  const { services } = (await response.json()) as { services: [string[], string[]][] }
  const byTld = new Map<string, string>()
  for (const [tlds, urls] of services) {
    const base = urls.find((url) => url.startsWith('https://'))
    if (base) for (const tld of tlds) byTld.set(tld.toLowerCase(), base.endsWith('/') ? base : `${base}/`)
  }
  return byTld
}

/** Asks the official registry when a domain was registered. `domain` must be a registrable domain. */
export function lookupRegistration(domain: string, signal: AbortSignal): Promise<Registration> {
  return registrations.get(domain, async () => {
    const tld = domain.slice(domain.lastIndexOf('.') + 1)
    const base = (await servers.get('dns', () => loadServers(signal))).get(tld)
    if (!base) return { kind: 'unsupported' }

    const response = await fetch(`${base}domain/${encodeURIComponent(domain)}`, {
      signal,
      headers: { accept: 'application/rdap+json' },
    })
    if (response.status === 404) return { kind: 'not_found' }
    if (!response.ok) throw new Error(`RDAP for .${tld} answered ${response.status}`)
    const body = (await response.json()) as { events?: { eventAction?: string; eventDate?: string }[] }
    const on = new Date(body.events?.find((event) => event.eventAction === 'registration')?.eventDate ?? '')
    return Number.isNaN(on.getTime()) ? { kind: 'no_date' } : { kind: 'registered', on }
  })
}

export function clearRdapCache(): void {
  servers.clear()
  registrations.clear()
}
