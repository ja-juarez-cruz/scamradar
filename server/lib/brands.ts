import { domainToUnicode } from 'node:url'
import { parse } from 'tldts'
import type { Brand, Finding, OfficialDomains, Validator, VerifiedStore } from '../engine/types.ts'
import { findOfficial } from './official-sites.ts'
import { pick } from './i18n.ts'
import { isSharedPlatform } from './shared-platforms.ts'

export type MatchKind = 'official' | 'lookalike' | 'typo' | 'name' | 'contains'
export interface BrandMatch {
  brand: Brand
  kind: MatchKind
  keyword?: string
}

// Letters from other alphabets that look like Latin ones.
const HOMOGLYPHS: Record<string, string> = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', і: 'i', ј: 'j', ѕ: 's', ӏ: 'l', к: 'k', м: 'm', т: 't', в: 'b', н: 'h',
  α: 'a', ο: 'o', ν: 'v', ρ: 'p', τ: 't', ι: 'i', κ: 'k', ı: 'i', ł: 'l', ø: 'o',
}
const DIGITS: Record<string, string> = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't' }

const stripAccents = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '')
const unmask = (text: string) =>
  stripAccents([...text].map((char) => HOMOGLYPHS[char] ?? DIGITS[char] ?? char).join('')).replace(/rn/g, 'm').replace(/vv/g, 'w')

/** Edits needed to turn one word into the other; swapping two neighbours counts as one. */
export function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
      }
    }
  }
  return rows[a.length][b.length]
}

const allowedTypos = (length: number) => (length >= 9 ? 2 : length >= 6 ? 1 : 0)

function compare(words: string[], labels: string[], keyword: string, ignore: string[], exact = false): MatchKind | null {
  if (words.includes(keyword)) return 'name'
  if (words.some((word) => unmask(word) === keyword)) return 'lookalike'
  if (exact) return null
  const isTypo = (word: string) =>
    !ignore.includes(word) && word[0] === keyword[0] && editDistance(unmask(word), keyword) <= allowedTypos(keyword.length)
  if (words.some(isTypo)) return 'typo'
  // "mercado-libre-ofertas" has the name split in two words.
  if (keyword.length >= 6 && labels.some((label) => unmask(label.replaceAll('-', '')).includes(keyword))) return 'contains'
  return null
}

const STRENGTH: MatchKind[] = ['contains', 'name', 'typo', 'lookalike', 'official']

/** The strongest link between a host name and a list of brands, or null. */
export function matchBrand(hostname: string, brands: Brand[]): BrandMatch | null {
  const host = parse(hostname, { allowPrivateDomains: true })
  if (host.isIp || !host.domain || !host.publicSuffix) return null
  const name = domainToUnicode(hostname).toLowerCase()
  const labels = name.split('.').slice(0, -host.publicSuffix.split('.').length)
  const words = labels.flatMap((label) => label.split('-')).filter(Boolean)

  let best: BrandMatch | null = null
  for (const brand of brands) {
    if (brand.domains.includes(host.domain)) return { brand, kind: 'official' }
    if (brand.allow?.includes(host.domain) || brand.allow?.includes(host.publicSuffix)) continue
    for (const keyword of brand.keywords) {
      const kind = compare(words, labels, keyword, brand.ignore ?? [], brand.exact)
      if (kind && (!best || STRENGTH.indexOf(kind) > STRENGTH.indexOf(best.kind))) best = { brand, kind, keyword }
    }
  }
  return best
}

/** Verified stores are protected too, but their names can be ordinary words ("animall"). */
export function storesAsBrands(stores: VerifiedStore[]): Brand[] {
  return stores.map(({ name, domains }) => ({
    name,
    domains,
    exact: true,
    keywords: [...new Set(domains.map((domain) => (parse(domain).domainWithoutSuffix ?? '').replaceAll('-', '')).filter((word) => word.length >= 5))],
  }))
}

const RISK: Record<Exclude<MatchKind, 'official'>, { risk: number; confidence: number }> = {
  lookalike: { risk: 0.95, confidence: 0.95 },
  typo: { risk: 0.9, confidence: 0.9 },
  name: { risk: 0.85, confidence: 0.85 },
  contains: { risk: 0.7, confidence: 0.6 },
}

/** Three letters such as "sat" also appear in unrelated names. */
const SHORT_KEYWORD = 3
const SHORT_CONFIDENCE = 0.5

/** Builds a "does this imitate a brand?" validator. Each pack brings its own list. */
interface CountrySites {
  sites: OfficialDomains[]
  country: { es: string; en: string }
}

export function createBrandValidator(id: string, brands: Brand[], country?: CountrySites): Validator {
  return {
    id,
    async run({ url, locale, protectedDomains = [] }): Promise<Finding> {
      const official = url && country && findOfficial(url, country.sites)
      if (official && country) {
        return {
          status: 'ok', risk: 0, confidence: 0.9,
          title: pick(locale, `Es el sitio de ${official.name} en ${country.country.es}`, `This is ${official.name}'s site in ${country.country.en}`),
          detail: pick(locale, 'La dirección coincide con una que la marca usa en este país.', 'The address matches one the brand uses in this country.'),
        }
      }
      const found = url && matchBrand(url.hostname, brands)
      // A country radar can know a brand's local domain, such as samsung.com.mx.
      const local = found && found.kind !== 'official' && protectedDomains.includes(parse(url.hostname).domain ?? '')
      const match = local ? { ...found, kind: 'official' as const } : found
      // A verified store's own domain: the verified-store check already says so.
      if (!url || !match || (match.kind === 'official' && match.brand.exact)) {
        return {
          status: 'ok', risk: 0, confidence: 0.3,
          title: pick(locale, 'No imita a las marcas de nuestra lista', 'Does not imitate the brands on our list'),
          detail: pick(
            locale,
            'Comparamos la dirección con las marcas que conocemos y no se parece a ninguna. Esta revisión solo busca imitaciones: las demás dicen más sobre el sitio.',
            'We compared the address with the brands we know and it resembles none of them. This check only looks for imitations: the other checks say more about the site.',
          ),
        }
      }
      const { name, domains } = match.brand
      if (match.kind === 'official') {
        const shared = isSharedPlatform(url.hostname)
        return {
          status: 'ok', risk: 0, confidence: shared ? 0.3 : 0.9,
          title: pick(locale, `Es un dominio de ${name}`, `This is a ${name} domain`),
          detail: shared
            ? pick(locale, 'Cualquiera puede publicar ahí: verifica quién es el vendedor.', 'Anyone can post there: verify who the seller is.')
            : local
              ? pick(locale, 'La dirección coincide con una que la marca usa en este país.', 'The address matches one the brand uses in this country.')
              : pick(locale, 'La dirección coincide con una que usa la marca.', 'The address matches one the brand uses.'),
        }
      }
      const { risk, confidence } = RISK[match.kind]
      const isShort = (match.keyword?.length ?? 0) <= SHORT_KEYWORD
      return {
        status: 'ok', risk, confidence: isShort ? SHORT_CONFIDENCE : confidence,
        title: pick(locale, `La dirección se parece a ${name}`, `The address resembles ${name}`),
        detail: pick(locale, `No está entre los dominios que conocemos de la marca (${domains.join(', ')}).`, `It is not among the brand domains we know (${domains.join(', ')}).`),
      }
    },
  }
}
