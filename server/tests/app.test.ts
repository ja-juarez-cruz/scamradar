import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { app } from '../app.ts'
import type { CheckResult, PackInfo } from '../engine/types.ts'
import { clearRdapCache } from '../lib/rdap.ts'
import { daysAgo, mockRdap } from './helpers.ts'

beforeEach(clearRdapCache)
afterEach(() => vi.unstubAllGlobals())

const check = (body: unknown, accept = 'application/json') =>
  app.request('/api/check', { method: 'POST', headers: { 'content-type': 'application/json', accept }, body: JSON.stringify(body) })

test('the demo case: Mexico raises a new lookalike store from caution to high', async () => {
  mockRdap({ registered: daysAgo(6) })
  const input = 'https://liverpol-ofertas.shop/tenis-70off'
  expect(await (await check({ input })).json()).toMatchObject({ level: 'caution', suggestedPacks: ['mx'] })
  const withMexico = (await (await check({ input, packs: ['mx'] })).json()) as CheckResult
  expect(withMexico).toMatchObject({ level: 'high', degraded: false })
  expect(withMexico.score).toBeGreaterThan(withMexico.scoreGlobalOnly)
})

test('streams one line per event', async () => {
  mockRdap({ registered: daysAgo(6) })
  const response = await check({ input: 'liverpol.shop', packs: ['mx'] }, 'application/x-ndjson')
  const events = (await response.text()).trim().split('\n').map((line) => JSON.parse(line).event)
  expect(events).toEqual(['start', 'signal', 'signal', 'signal', 'result'])
})

test('accepts base64url input', async () => {
  const input = Buffer.from('Depósito urgente').toString('base64url')
  expect(await (await check({ input, encoding: 'base64url' })).json()).toMatchObject({ input: 'Depósito urgente', level: 'inconclusive' })
})

test('rejects bad requests with a friendly message', async () => {
  for (const body of [null, {}, { input: '  ' }, { input: 'a'.repeat(5001) }, { input: 'a', packs: 'mx' }]) {
    expect((await check(body)).status).toBe(400)
  }
  expect((await check({ input: 'a'.repeat(70_000) })).status).toBe(413)
})

test('answers in the language asked for, with what to do after paying', async () => {
  mockRdap({ registered: daysAgo(6) })
  const english = (await (await check({ input: 'c0ppel.shop', packs: ['mx'], locale: 'en' })).json()) as CheckResult
  expect(english.headline).toBe('Don’t pay yet')
  expect(english.signals.at(-1)?.title).toBe('The address resembles Coppel')
  expect(english.afterFraud.map(({ title }) => title)).toContain('File a complaint')
  const global = (await (await check({ input: 'c0ppel.shop' })).json()) as CheckResult
  expect(global.afterFraud.map(({ title }) => title)).toEqual(['Llama a tu banco', 'Guarda las pruebas'])
})

test('health and packs respond', async () => {
  expect(await (await app.request('/api/health')).json()).toEqual({ status: 'ok' })
  const packs = (await (await app.request('/api/packs')).json()) as PackInfo[]
  expect(packs.map(({ id }) => id)).toEqual(['global', 'mx'])
  expect(packs[1].brands).toContain('Coppel')
  expect(packs[1].links.map(({ url }) => url)).toContain('https://www.condusef.gob.mx/')
})
