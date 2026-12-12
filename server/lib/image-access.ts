import { createClient } from '@aws-amplifygen3/backend-client-js'
import { backendRpc } from './backend.ts'

export const IMAGES_PER_DAY = Number(process.env.IMAGES_PER_DAY ?? 10)

/**
 * The signed-in person behind a token, checked by the backend itself. Null for a missing or dead
 * token; 'alias' for an address with a "+alias", which would let one person count as many.
 */
export async function verifyUser(token: string): Promise<string | 'alias' | null> {
  const url = process.env.AMPLIFY_BACKEND_URL
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY
  if (!url || !key || !token) return null
  const client = createClient(url, key, { webTokenProvider: () => token })
  const [who, alias] = await Promise.all([client.rpc('whoami'), client.rpc('uses_email_alias')])
  if (who.error || typeof who.data !== 'string' || !who.data) return null
  // Fails closed: if the alias question cannot be answered, the request is refused as one.
  return alias.error || alias.data !== false ? 'alias' : who.data
}

export type ImageQuota = { allowed: true; left: number } | { allowed: false; left: 0 } | 'unavailable'

/** Spends one of the person's screenshots for today. */
export async function takeImageCall(owner: string, limit = IMAGES_PER_DAY, rpc = backendRpc()): Promise<ImageQuota> {
  if (!rpc) return 'unavailable'
  const { data, error } = await rpc('take_image_call', { owner, daily_limit: limit })
  if (error) {
    console.error(JSON.stringify({ event: 'image_quota_failed', error: JSON.stringify(error).slice(0, 300) }))
    return 'unavailable'
  }
  return typeof data === 'number' ? { allowed: true, left: Math.max(0, limit - data) } : { allowed: false, left: 0 }
}

const SIGNATURES: [string, number[]][] = [
  ['image/jpeg', [0xff, 0xd8, 0xff]],
  ['image/png', [0x89, 0x50, 0x4e, 0x47]],
  ['image/webp', [0x52, 0x49, 0x46, 0x46]],
]

/** The media type from the file's first bytes, never from what the browser claims. */
export function imageType(bytes: Uint8Array): string | null {
  const found = SIGNATURES.find(([, magic]) => magic.every((byte, index) => bytes[index] === byte))
  if (!found) return null
  if (found[0] === 'image/webp' && String.fromCharCode(...bytes.slice(8, 12)) !== 'WEBP') return null
  return found[0]
}
