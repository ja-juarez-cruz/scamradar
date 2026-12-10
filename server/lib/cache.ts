/** In-memory cache. Each server instance has its own, and it is lost on restart. */
export class TtlCache<T> {
  readonly #entries = new Map<string, { value: T; expires: number }>()
  readonly #ttlMs: number
  readonly #maxEntries: number

  constructor(ttlMs: number, maxEntries = 1_000) {
    this.#ttlMs = ttlMs
    this.#maxEntries = maxEntries
  }

  /** Only successful loads are kept, so a failure is retried on the next call. */
  async get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.#entries.get(key)
    if (hit && hit.expires > Date.now()) return hit.value
    const value = await load()
    this.#entries.delete(key)
    if (this.#entries.size >= this.#maxEntries) {
      const oldest = this.#entries.keys().next()
      if (!oldest.done) this.#entries.delete(oldest.value)
    }
    this.#entries.set(key, { value, expires: Date.now() + this.#ttlMs })
    return value
  }

  clear(): void {
    this.#entries.clear()
  }
}
