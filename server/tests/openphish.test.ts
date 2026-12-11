import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { indexFeed, matchFeed } from '../lib/phish-feed.ts'
import validator, { openPhishFeed } from '../packs/global/validators/openphish.ts'
import { urlContext } from './helpers.ts'

const FEED = ['https://pago-bbva.pages.dev/', 'http://www.tienda-falsa.shop/login', 'https://www.facebook.com/pages/Fake-Store-123', 'not a url', ''].join('\n')

beforeEach(() => openPhishFeed.clear())
afterEach(() => vi.unstubAllGlobals())

const serve = (body = FEED, status = 200) => {
  const mock = vi.fn(async () => new Response(body, { status }))
  vi.stubGlobal('fetch', mock)
  return mock
}

test('matches the exact page, the same site, and never a whole shared platform', () => {
  const index = indexFeed(FEED.split('\n'))
  expect(index.size).toBe(3)
  expect(matchFeed(index, new URL('https://PAGO-BBVA.pages.dev'))).toBe('page')
  expect(matchFeed(index, new URL('https://tienda-falsa.shop/login/'))).toBe('page')
  expect(matchFeed(index, new URL('https://tienda-falsa.shop/login/paso2'))).toBe('page')
  expect(matchFeed(index, new URL('https://tienda-falsa.shop/'))).toBe('site')
  expect(matchFeed(index, new URL('https://tienda-falsa.shop/loginx'))).toBe('site')
  expect(matchFeed(index, new URL('https://facebook.com/pages/Fake-Store-123'))).toBe('page')
  expect(matchFeed(index, new URL('https://facebook.com/my-real-shop'))).toBeNull()
  expect(matchFeed(index, new URL('https://otro.pages.dev/'))).toBeNull()
})

test('a reported page is critical, and the link is never sent anywhere', async () => {
  const mock = serve()
  const finding = await validator.run(urlContext('https://pago-bbva.pages.dev/entrar?x=1'))
  expect(finding).toMatchObject({ risk: 1, critical: true, title: 'Reportado como phishing' })
  expect(await validator.run(urlContext('https://coppel.com'))).toMatchObject({ risk: 0, confidence: 0.3 })
  expect(mock).toHaveBeenCalledTimes(1) // Downloaded once, then kept in memory.
  expect(JSON.stringify(mock.mock.calls)).not.toContain('pago-bbva')
})

test('a failed download is an error the first time, and the old list is used later', async () => {
  serve('', 503)
  await expect(validator.run(urlContext('https://pago-bbva.pages.dev/'))).rejects.toThrow('503')
  serve()
  await validator.run(urlContext('https://coppel.com'))
  vi.useFakeTimers({ now: Date.now() + 2 * 3_600_000, toFake: ['Date'] })
  serve('', 503)
  expect(await validator.run(urlContext('https://pago-bbva.pages.dev/'))).toMatchObject({ critical: true })
  vi.useRealTimers()
})
