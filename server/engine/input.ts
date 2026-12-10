import { parse } from 'tldts'
import { matchBrand } from '../lib/brands.ts'
import type { InputType, Pack } from './types.ts'

export interface ParsedInput {
  input: string
  type: InputType
  url?: URL
}

function toUrl(candidate: string): URL | undefined {
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(candidate) ? candidate : `https://${candidate}`
  if (!URL.canParse(withScheme)) return undefined
  const url = new URL(withScheme)
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
  const host = parse(url.hostname)
  return host.isIp || (host.domain && host.isIcann) ? url : undefined
}

const trimPunctuation = (word: string) => word.replace(/^[<("'«¡¿]+|[>)"'».,;:!?]+$/g, '')

export function parseInput(raw: string): ParsedInput {
  const input = raw.trim()

  const digits = input.replace(/\D/g, '')
  if (/^\+?[\d\s().-]+$/.test(input) && digits.length >= 8 && digits.length <= 15 && !/^\d+(\.\d+){3}$/.test(input)) {
    return { input, type: 'phone' }
  }

  if (!/\s/.test(input)) {
    const url = input.includes('@') && !input.includes('://') ? undefined : toUrl(input)
    if (url) return { input, type: 'url', url }
  }

  // A message: look for the first link in it. An email address is not a link.
  for (const word of input.split(/\s+/).map(trimPunctuation)) {
    if (!word.includes('.') || (word.includes('@') && !word.includes('://'))) continue
    const url = toUrl(word)
    if (url) return { input, type: 'text', url }
  }
  return { input, type: 'text' }
}

/** Countries that look relevant to this input, from what each pack's manifest declares. */
export function suggestPacks({ input, type, url }: ParsedInput, packs: Iterable<Pack>): string[] {
  const suggested: string[] = []
  for (const { manifest, brands } of packs) {
    if (manifest.always) continue
    const { tlds = [], phone_prefix = [], currency = [] } = manifest.detect ?? {}
    const compact = input.replace(/[\s().-]/g, '')
    const matches =
      (url && tlds.some((tld) => url.hostname.endsWith(tld))) ||
      (url && matchBrand(url.hostname, brands) !== null) ||
      (type === 'phone' && phone_prefix.some((prefix) => compact.startsWith(prefix))) ||
      (type === 'text' && currency.some((code) => new RegExp(`\\b${code}\\b`).test(input)))
    if (matches) suggested.push(manifest.pack_id)
  }
  return suggested
}
