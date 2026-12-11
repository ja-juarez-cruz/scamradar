import { isIP } from 'node:net'

/**
 * Allows a burst of requests and then a steady pace, per key. It lives in memory, so each
 * server instance counts on its own: it stops abuse without waking the database, but it
 * is not an exact quota. Spending limits need a shared counter.
 */
export class RateLimiter {
  /** When each key will have its full burst available again, in milliseconds. */
  readonly #fullAt = new Map<string, number>()
  readonly #burst: number
  readonly #refillMs: number
  readonly #maxKeys: number

  constructor({ burst, refillMs, maxKeys = 10_000 }: { burst: number; refillMs: number; maxKeys?: number }) {
    this.#burst = burst
    this.#refillMs = refillMs
    this.#maxKeys = maxKeys
  }

  /** Uses one request. Returns 0 when allowed, or the seconds to wait. */
  take(key: string, now = Date.now()): number {
    const fullAt = Math.max(now, this.#fullAt.get(key) ?? now)
    const waitMs = fullAt - now - (this.#burst - 1) * this.#refillMs
    // Delete and set keeps the least recently seen key first, ready to be dropped.
    this.#fullAt.delete(key)
    if (this.#fullAt.size >= this.#maxKeys) {
      const oldest = this.#fullAt.keys().next()
      if (!oldest.done) this.#fullAt.delete(oldest.value)
    }
    this.#fullAt.set(key, waitMs > 0 ? fullAt : fullAt + this.#refillMs)
    return Math.max(0, Math.ceil(waitMs / 1000))
  }

  clear(): void {
    this.#fullAt.clear()
  }
}

/**
 * Identifies who is calling from CloudFront-Viewer-Address ("address:port"). CloudFront
 * writes it from the connection and replaces any value the caller sends. X-Forwarded-For
 * is not used: the caller can write its first entries, and Amplify appends three of its
 * own servers after the real one. Without the header (local development) everyone shares
 * one limit.
 */
export function clientKey(viewerAddress: string | undefined): string {
  const address = viewerAddress?.slice(0, viewerAddress.lastIndexOf(':')).trim().toLowerCase() ?? ''
  const version = isIP(address)
  if (version === 0) return 'unknown'
  if (version === 4) return address
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address)
  if (mapped) return mapped[1]
  // One home or phone gets a whole /64 in IPv6, so the first four groups identify it.
  const [head, tail] = address.split('%')[0].split('::')
  const start = head ? head.split(':') : []
  const end = tail ? tail.split(':') : []
  const groups = tail === undefined ? start : [...start, ...Array<string>(Math.max(0, 8 - start.length - end.length)).fill('0'), ...end]
  return `${groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(':')}::/64`
}
