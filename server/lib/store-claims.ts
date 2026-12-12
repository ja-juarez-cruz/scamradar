import { createClient } from '@aws-amplifygen3/backend-client-js'
import { lookup } from 'node:dns/promises'
import { openPhishFeed } from '../packs/global/validators/openphish.ts'
import { backendRpc, type Rpc } from './backend.ts'
import { isLocalAddress } from './local-address.ts'
import { matchFeed } from './phish-feed.ts'
import { findProof } from './store-proof.ts'

export interface StoreClaim {
  id: number
  domain: string
  code: string
  status: 'waiting' | 'proved' | 'verified' | 'rejected'
}

/** What one check of a claim found, shown to the owner point by point. */
export interface StoreCheck {
  status: StoreClaim['status']
  /** How the code was found, or null when it is not published yet. */
  proof: 'dns' | 'file' | null
  https: boolean
  listed: boolean
}

/** The person's own claim, read with their token, so row level security decides whose it is. */
export async function loadClaim(token: string, id: number): Promise<StoreClaim | null> {
  const url = process.env.AMPLIFY_BACKEND_URL
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  if (!url || !key) return null
  const client = createClient(url, key, { webTokenProvider: () => token })
  const { data, error } = await client.from('store_claims').select('id, domain, code, status').eq('id', id).limit(1)
  if (error) throw new Error(`claim: ${JSON.stringify(error).slice(0, 200)}`)
  return ((data ?? [])[0] as StoreClaim | undefined) ?? null
}

/**
 * Whether every address the domain points to is on the public internet. The check reaches the
 * owner's site, so a name that points inside the cloud or a home network is never fetched.
 */
export async function isPublicDomain(domain: string, resolve = (name: string) => lookup(name, { all: true })): Promise<boolean> {
  try {
    const addresses = await resolve(domain)
    return addresses.length > 0 && addresses.every(({ address }) => !isLocalAddress(address))
  } catch {
    return false
  }
}

/** The site answers over HTTPS. Redirects are not followed: an answer of any kind from the site itself counts. */
export async function answersHttps(domain: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const response = await fetcher(`https://${domain}/`, { redirect: 'manual', signal: AbortSignal.timeout(8_000) }).catch(() => null)
  return response !== null && response.status > 0 && response.status < 500
}

/** How a claim's site is looked at; tests replace it. */
export interface SiteProbe {
  isPublic: (domain: string) => Promise<boolean>
  proof: (domain: string, code: string) => Promise<'dns' | 'file' | null>
  https: (domain: string) => Promise<boolean>
  listed: (domain: string) => Promise<boolean>
}

const realProbe: SiteProbe = {
  isPublic: (domain) => isPublicDomain(domain),
  proof: (domain, code) => findProof(domain, code),
  https: (domain) => answersHttps(domain),
  // If the list cannot be loaded, the maintainer's review checks it again before approving.
  listed: async (domain) => {
    const feed = await openPhishFeed.get(AbortSignal.timeout(10_000)).catch(() => null)
    return feed ? matchFeed(feed, new URL(`https://${domain}/`)) !== null : false
  },
}

/** Checks a claim's site; when the code is there, the site answers and it is not on a phishing list, the claim waits for the maintainer. */
export async function checkClaim(claim: StoreClaim, owner: string, rpc: Rpc | undefined = backendRpc(), probe: SiteProbe = realProbe): Promise<StoreCheck> {
  const nothing = { status: claim.status, proof: null, https: false, listed: false }
  if (claim.status === 'verified' || claim.status === 'rejected') return nothing
  if (!(await probe.isPublic(claim.domain))) return nothing
  const [proof, https, listed] = await Promise.all([probe.proof(claim.domain, claim.code), probe.https(claim.domain), probe.listed(claim.domain)])
  let status = claim.status
  if (proof && https && !listed && rpc) {
    const { data, error } = await rpc('mark_store_proved', { claim: claim.id, owner, method: proof })
    if (error) console.error(JSON.stringify({ event: 'store_mark_failed', error: JSON.stringify(error).slice(0, 300) }))
    if (data === true) status = 'proved'
  }
  return { status, proof, https, listed }
}
