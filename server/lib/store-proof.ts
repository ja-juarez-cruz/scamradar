import { randomBytes } from 'node:crypto'
import { resolveTxt } from 'node:dns/promises'
import { parse } from 'tldts'

export const PROOF_FILE = '/.well-known/scamradar.txt'

/** A new code for one store. It is not secret: it proves control because only the owner can publish it. */
export const newCode = () => `scamradar-verify=${randomBytes(12).toString('hex')}`

/** The registrable domain, so www.animall.com.mx and animall.com.mx are one store. */
export function storeDomain(input: string): string {
  const domain = parse(input.includes('://') ? input : `https://${input}`).domain
  if (!domain) throw new Error(`"${input}" is not a domain`)
  return domain
}

interface Network {
  txt: (domain: string) => Promise<string[][]>
  fetch: typeof fetch
}

const defaults: Network = { txt: resolveTxt, fetch }

/** Looks for the code in the domain's DNS TXT records. */
export async function hasDnsProof(domain: string, code: string, network = defaults): Promise<boolean> {
  try {
    return (await network.txt(domain)).some((parts) => parts.join('').trim() === code)
  } catch {
    return false // No TXT records at all.
  }
}

/**
 * Looks for the code in https://<domain>/.well-known/scamradar.txt. Follows a few
 * redirects, but only within the same domain, so a page elsewhere cannot answer for it.
 */
export async function hasFileProof(domain: string, code: string, network = defaults): Promise<boolean> {
  let url = new URL(`https://${domain}${PROOF_FILE}`)
  for (let hop = 0; hop < 4; hop++) {
    const response = await network.fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(8_000) }).catch(() => null)
    if (!response) return false
    const location = response.headers.get('location')
    if (response.status >= 300 && response.status < 400 && location) {
      const next = new URL(location, url)
      if (next.protocol !== 'https:' || parse(next.hostname).domain !== domain) return false
      url = next
      continue
    }
    if (!response.ok) return false
    const text = (await response.text()).slice(0, 1_000)
    return text.split(/\s+/).includes(code)
  }
  return false
}

export async function findProof(domain: string, code: string, network = defaults): Promise<'dns' | 'file' | null> {
  if (await hasDnsProof(domain, code, network)) return 'dns'
  return (await hasFileProof(domain, code, network)) ? 'file' : null
}
