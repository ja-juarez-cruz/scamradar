import { parse } from 'tldts'
import type { Brand, OfficialDomains, Resource } from '../engine/types.ts'

/** One row of `db query --output json` on radar_proposals: jsonb columns come as JSON text. */
interface ProposalRow {
  country: string
  brands: unknown
  report_to: unknown
  contacts: unknown
  scams: unknown
}

interface Named { name: string; url: string }
interface Contact { name: string; kind: 'phone' | 'email'; value: string }

/** What a radar's maintainer reviews: one entry per site or contact, with how many people proposed it. */
export type Change =
  | { type: 'brand'; name: string; domain: string; votes: number }
  | { type: 'country_site'; name: string; domain: string; votes: number; globalBrand: string }
  | { type: 'report_site'; name: string; url: string; votes: number }
  | { type: 'contact'; name: string; kind: 'phone' | 'email'; value: string; votes: number }

export interface Review {
  country: string
  people: number
  /** Not in the radar yet: these wait for a yes. */
  changes: Change[]
  /** Already in the radar, shown so the maintainer sees nothing was lost. */
  known: string[]
  notes: string[]
}

export interface PackData {
  brands: Brand[]
  officialDomains: OfficialDomains[]
  resources: Resource[]
}

const list = <T>(value: unknown): T[] => {
  const parsed = typeof value === 'string' ? JSON.parse(value) : value
  return Array.isArray(parsed) ? (parsed as T[]) : []
}

/** The domain people own, so www.liverpool.com.mx and liverpool.com.mx are one site. */
export const registrable = (url: string) => {
  const host = new URL(url).hostname
  return parse(host).domain ?? host
}

const digits = (text: string) => text.split(/ext/i)[0].replace(/\D/g, '')

/**
 * Joins every proposal for one country and compares it with the radar as it is. A site of a
 * global brand becomes that brand's site in the country, never a second brand.
 */
export function reviewProposals(rows: ProposalRow[], country: string, pack: PackData, globalBrands: Brand[]): Review {
  const mine = rows.filter((row) => row.country === country)
  const votes = new Map<string, number>()
  const vote = (key: string) => votes.set(key, (votes.get(key) ?? 0) + 1)
  const brandSites = new Map<string, Named>()
  const reportSites = new Map<string, Named>()
  const contacts = new Map<string, Contact>()
  const notes: string[] = []

  for (const row of mine) {
    const seen = new Set<string>()
    const once = (key: string) => {
      if (!seen.has(key)) vote(key)
      seen.add(key)
    }
    for (const site of list<Named>(row.brands)) {
      const domain = registrable(site.url)
      if (!brandSites.has(domain)) brandSites.set(domain, site)
      once(`brand:${domain}`)
    }
    for (const site of list<Named>(row.report_to)) {
      if (!reportSites.has(site.url)) reportSites.set(site.url, site)
      once(`report:${site.url}`)
    }
    for (const contact of list<Contact>(row.contacts)) {
      const key = contact.kind === 'phone' ? digits(contact.value) : contact.value.toLowerCase()
      if (!contacts.has(key)) contacts.set(key, contact)
      once(`contact:${key}`)
    }
    if (typeof row.scams === 'string' && row.scams.trim()) notes.push(...row.scams.split('\n').filter(Boolean))
  }

  const changes: Change[] = []
  const known: string[] = []
  const ownDomains = new Set([...pack.brands, ...pack.officialDomains].flatMap(({ domains }) => domains))
  for (const [domain, site] of brandSites) {
    const count = votes.get(`brand:${domain}`) ?? 0
    if (ownDomains.has(domain)) {
      known.push(`${site.name} (${domain})`)
      continue
    }
    const global = globalBrands.find(({ domains, keywords }) => domains.includes(domain) || keywords.includes(domain.split('.')[0]))
    if (global) changes.push({ type: 'country_site', name: global.name, domain, votes: count, globalBrand: global.name })
    else changes.push({ type: 'brand', name: site.name, domain, votes: count })
  }

  const ownUrls = new Set(pack.resources.flatMap(({ url }) => (url ? [url] : [])))
  for (const [url, site] of reportSites) {
    if (ownUrls.has(url)) known.push(`${site.name} (${new URL(url).hostname})`)
    else changes.push({ type: 'report_site', name: site.name, url, votes: votes.get(`report:${url}`) ?? 0 })
  }

  const ownPhones = new Set(pack.resources.flatMap(({ phone }) => (phone ? [digits(phone)] : [])))
  const ownText = JSON.stringify(pack.resources).toLowerCase()
  for (const [key, contact] of contacts) {
    const exists = contact.kind === 'phone' ? ownPhones.has(key) : ownText.includes(key)
    if (exists) known.push(`${contact.name} (${contact.value})`)
    else changes.push({ type: 'contact', ...contact, votes: votes.get(`contact:${key}`) ?? 0 })
  }

  return { country, people: mine.length, changes: changes.sort((a, b) => b.votes - a.votes), known, notes }
}

/** Words to recognize a brand in an address: "Banco Azteca" looks for "bancoazteca". */
export function keywordFor(name: string, domain: string): string {
  const fromName = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '')
  return fromName.length >= 3 ? fromName : domain.split('.')[0]
}

export interface Texts { title: { es: string; en: string }; detail: { es: string; en: string } }

/** The radar's data with the accepted changes in it. Contacts and report sites need their words in both languages. */
export function applyChanges(pack: PackData, accepted: { change: Change; texts?: Texts }[]): PackData {
  const brands = [...pack.brands]
  const officialDomains = pack.officialDomains.map((entry) => ({ ...entry, domains: [...entry.domains] }))
  const resources = [...pack.resources]
  for (const { change, texts } of accepted) {
    if (change.type === 'brand') {
      const keyword = keywordFor(change.name, change.domain)
      // Short names are close to ordinary words: match them exactly, never as typos.
      brands.push({ name: change.name, keywords: [keyword], domains: [change.domain], ...(keyword.length < 5 ? { exact: true } : {}) })
    } else if (change.type === 'country_site') {
      const entry = officialDomains.find(({ name }) => name === change.globalBrand)
      if (entry) entry.domains.push(change.domain)
      else officialDomains.push({ name: change.globalBrand, domains: [change.domain] })
    } else if (texts) {
      resources.push({
        title: texts.title,
        detail: texts.detail,
        ...(change.type === 'report_site' ? { url: change.url } : change.kind === 'phone' ? { phone: change.value } : {}),
      })
    }
  }
  return { brands, officialDomains, resources }
}
