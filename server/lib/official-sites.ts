import { parse } from 'tldts'
import type { OfficialDomains, Pack } from '../engine/types.ts'

const hostPath = (url: URL) => `${url.hostname.replace(/^www\./, '')}${url.pathname}`.toLowerCase()

/** The entry for a site that is one of a brand's domains or one of its country sections. */
export function findOfficial(url: URL, entries: OfficialDomains[]): OfficialDomains | undefined {
  const domain = parse(url.hostname).domain
  const path = hostPath(url)
  return entries.find(
    ({ domains, urls = [] }) => (domain !== null && domains.includes(domain)) || urls.some((prefix) => path === prefix || path.startsWith(`${prefix}/`)),
  )
}

/** Whether a country radar already lists this site, as a brand domain, a country section or a verified store. */
export function isListed(url: URL, pack: Pack): boolean {
  const domain = parse(url.hostname).domain
  const domains = [...pack.brands, ...pack.verifiedStores].flatMap(({ domains }) => domains)
  return (domain !== null && domains.includes(domain)) || findOfficial(url, pack.officialDomains) !== undefined
}
