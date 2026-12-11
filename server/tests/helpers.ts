import { vi } from 'vitest'
import type { CheckContext, Finding, Pack } from '../engine/types.ts'

export const finding = (over: Partial<Finding> = {}): Finding => ({
  status: 'ok', risk: 0, confidence: 1, title: 't', detail: 'd', ...over,
})

export const urlContext = (link: string): CheckContext => ({
  input: link, type: 'url', url: new URL(link), locale: 'es', hints: [], protectedDomains: [], signal: new AbortController().signal,
})

export function fakePack(id: string, run: () => Promise<Finding>, always = false): [string, Pack] {
  return [id, {
    manifest: { pack_id: id, name: { es: id, en: id }, version: '1', locale: 'es', status: 'beta', always, validators: [] },
    validators: [{ id: `${id}.test`, label: { es: id, en: id }, inputs: ['url'], weight: 0.5, run }],
    brands: [],
    afterFraud: [],
    aiHints: [],
    verifiedStores: [],
    officialDomains: [],
  }]
}

/** Replaces the network: IANA's server list plus one registry answer. */
export function mockRdap(answer: { status?: number; registered?: Date }) {
  const mock = vi.fn(async (input: string | URL | Request) => {
    if (String(input).includes('openphish')) return new Response('https://reported-phish.pages.dev/\n')
    if (String(input).includes('data.iana.org')) {
      return Response.json({ services: [[['shop', 'com'], ['https://rdap.test/']]] })
    }
    const events = answer.registered ? [{ eventAction: 'registration', eventDate: answer.registered.toISOString() }] : []
    return Response.json({ events }, { status: answer.status ?? 200 })
  })
  vi.stubGlobal('fetch', mock)
  return mock
}

export const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000 - 1_000)
