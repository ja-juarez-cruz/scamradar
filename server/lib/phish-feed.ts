import { isOpenPlatform } from './shared-platforms.ts'

const HOUR = 3_600_000

/** Host without "www." and path without a trailing slash, so equal addresses compare equal. */
export function addressKey(url: URL): { host: string; page: string } {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '')
  const path = url.pathname.replace(/\/+$/, '')
  return { host, page: `${host}${path}${url.search}` }
}

export interface FeedIndex {
  hosts: Set<string>
  pages: string[]
  size: number
}

export function indexFeed(lines: string[]): FeedIndex {
  const index: FeedIndex = { hosts: new Set(), pages: [], size: 0 }
  for (const line of lines) {
    let url: URL
    try {
      url = new URL(line.trim())
    } catch {
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    const { host, page } = addressKey(url)
    index.size++
    index.pages.push(page)
    // On facebook.com a reported page says nothing about the rest of the site.
    if (!isOpenPlatform(host)) index.hosts.add(host)
  }
  return index
}

export type FeedMatch = 'page' | 'site' | null

export function matchFeed(index: FeedIndex, url: URL): FeedMatch {
  const { host, page } = addressKey(url)
  if (index.pages.some((reported) => page === reported || page.startsWith(`${reported}/`) || page.startsWith(`${reported}?`))) return 'page'
  return index.hosts.has(host) ? 'site' : null
}

/**
 * Downloads a public list and keeps it in memory. The person's link never leaves the
 * server: we compare it here. If a refresh fails, the last list is used for a day.
 */
export class FeedCache {
  #index: FeedIndex | undefined
  #loadedAt = 0
  #loading: Promise<FeedIndex> | undefined
  readonly #url: string
  readonly #refreshMs: number

  constructor(url: string, refreshMs = HOUR) {
    this.#url = url
    this.#refreshMs = refreshMs
  }

  async get(signal: AbortSignal): Promise<FeedIndex> {
    const age = Date.now() - this.#loadedAt
    if (this.#index && age < this.#refreshMs) return this.#index
    // One download at a time, even when many checks arrive together.
    this.#loading ??= this.#load().finally(() => {
      this.#loading = undefined
    })
    try {
      return await raceAbort(this.#loading, signal)
    } catch (error) {
      if (this.#index && age < 24 * HOUR) return this.#index
      throw error
    }
  }

  async #load(): Promise<FeedIndex> {
    const response = await fetch(this.#url, { headers: { 'user-agent': 'ScamRadar' }, signal: AbortSignal.timeout(10_000) })
    if (!response.ok) throw new Error(`feed answered ${response.status}`)
    const index = indexFeed((await response.text()).split('\n'))
    if (index.size === 0) throw new Error('feed was empty')
    this.#index = index
    this.#loadedAt = Date.now()
    return index
  }

  clear(): void {
    this.#index = undefined
    this.#loadedAt = 0
  }
}

function raceAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) return Promise.reject(new Error('aborted'))
  return new Promise((resolve, reject) => {
    const abort = () => reject(new Error('aborted'))
    signal.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}
