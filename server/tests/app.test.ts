import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { app, checkLimiter } from '../app.ts'
import type { CheckResult, PackInfo } from '../engine/types.ts'
import { clearRdapCache } from '../lib/rdap.ts'
import { openPhishFeed } from '../packs/global/validators/openphish.ts'
import { daysAgo, mockRdap } from './helpers.ts'

beforeEach(() => {
  clearRdapCache()
  openPhishFeed.clear()
  checkLimiter.clear()
})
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
  expect(events).toEqual(['start', 'signal', 'signal', 'signal', 'signal', 'signal', 'signal', 'signal', 'result'])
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
  expect(english.signals.find(({ validatorId }) => validatorId === 'mx.brand_typosquat')?.title).toBe('The address resembles Coppel')
  expect(english.afterFraud.map(({ title }) => title)).toContain('File a complaint with CONDUSEF')
  const global = (await (await check({ input: 'c0ppel.shop' })).json()) as CheckResult
  expect(global.afterFraud.map(({ title }) => title)).toEqual(['Llama a tu banco', 'Guarda las pruebas'])
})

test('limits one person without affecting the others, and a false address does not help', async () => {
  const from = (address: string) =>
    app.request('/api/check', { method: 'POST', headers: { 'cloudfront-viewer-address': address, 'x-forwarded-for': `10.0.0.${Math.random()}` }, body: '{}' })
  for (let i = 0; i < 20; i++) expect((await from(`192.0.2.1:${1000 + i}`)).status).toBe(400)
  const limited = await from('192.0.2.1:2000')
  expect(limited.status).toBe(429)
  expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)
  expect(await limited.json()).toMatchObject({ error: 'rate_limited' })
  expect((await from('192.0.2.2:1000')).status).toBe(400)
  expect((await app.request('/api/health', { headers: { 'cloudfront-viewer-address': '192.0.2.1:1' } })).status).toBe(200)
})

test('logs one summary per check, without what the person pasted', async () => {
  mockRdap({ registered: daysAgo(6) })
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  const input = 'Mi pedido 48213 de Ana: https://c0ppel.shop/pago?cliente=ana'
  await (await check({ input, packs: ['mx'] }, 'application/x-ndjson')).text()
  const lines = log.mock.calls.map(([line]) => String(line))
  log.mockRestore()
  expect(lines).toHaveLength(1)
  const summary = JSON.parse(lines[0])
  expect(summary).toMatchObject({ event: 'check_done', input_type: 'text', has_link: true, packs: ['global', 'mx'], level: 'high' })
  expect(summary.checks.find(({ id }: { id: string }) => id === 'mx.brand_typosquat')).toMatchObject({ status: 'ok', risk: 0.95 })
  for (const secret of ['c0ppel', 'ana', '48213', 'Coppel', 'pedido']) expect(lines[0].toLowerCase()).not.toContain(secret.toLowerCase())
})

test('health and packs respond', async () => {
  expect(await (await app.request('/api/health')).json()).toEqual({ status: 'ok' })
  const packs = (await (await app.request('/api/packs')).json()) as PackInfo[]
  expect(packs.map(({ id }) => id)).toEqual(['global', 'mx'])
  expect(packs[1].brands).toContain('Coppel')
  expect(packs[1].links.map(({ url }) => url)).toContain('https://phpapps.condusef.gob.mx/fraudes_financieros/index.php')
})

test('with Mexico Radar on, samsung.com.mx is a Samsung domain', async () => {
  const response = await app.request('/api/check', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input: 'https://samsung.com.mx/', packs: ['mx'], locale: 'es' }),
  })
  const result = (await response.json()) as CheckResult
  expect(result.signals.find(({ validatorId }) => validatorId === 'global.brand_typosquat')).toMatchObject({ risk: 0, title: 'Es un dominio de Samsung' })
})

const checkUrl = async (input: string) => {
  const response = await app.request('/api/check', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ input, packs: ['mx'], locale: 'es' }),
  })
  return (await response.json()) as CheckResult
}

test('Mexico Radar knows samsung.com/mx, and does not offer to list it again', async () => {
  mockRdap({ registered: daysAgo(12_000) })
  const result = await checkUrl('https://www.samsung.com/mx/smartphones/')
  expect(result.signals.find(({ validatorId }) => validatorId === 'mx.brand_typosquat')?.title).toBe('Es el sitio de Samsung en México')
  expect(result).toMatchObject({ level: 'low', score: 0, proposable: [] })
})

test('a clean site that a radar does not list can be proposed to it, never one with an alert', async () => {
  mockRdap({ registered: daysAgo(12_000) })
  const clean = await checkUrl('https://www.tienda-de-barrio.com/inicio')
  expect(clean).toMatchObject({ level: 'low', score: 0, proposable: ['mx'] })
  mockRdap({ registered: daysAgo(6) })
  const young = await checkUrl('https://www.tienda-nueva.com/inicio')
  expect(young.score).toBeGreaterThan(0)
  expect(young.proposable).toEqual([])
})

test('a link to a domain that does not exist counts as an alert', async () => {
  const dns = await import('node:dns/promises')
  vi.mocked(dns.resolveNs).mockRejectedValueOnce(Object.assign(new Error('queryNs ENOTFOUND'), { code: 'ENOTFOUND' }))
  mockRdap({ status: 404 })
  const result = await checkUrl('https://dhl-entregas.com/pago')
  expect(result.signals.find(({ validatorId }) => validatorId === 'global.domain_age')?.title).toBe('El dominio no existe')
  expect(result).toMatchObject({ level: 'caution', score: 63 })
})

test('the home example is high risk even when the .shop registry is busy', async () => {
  const dns = await import('node:dns/promises')
  const missing = () => Object.assign(new Error('queryNs ENOTFOUND'), { code: 'ENOTFOUND' })
  vi.mocked(dns.resolveNs).mockRejectedValueOnce(missing()).mockRejectedValueOnce(missing())
  mockRdap({ status: 429 })
  expect(await checkUrl('c0ppel.shop')).toMatchObject({ level: 'high', score: 84, scoreGlobalOnly: 43, degraded: false })
})

test('a link to a bare IP is flagged without asking any registry', async () => {
  const fetch = mockRdap({})
  const result = await checkUrl('http://123.234.235.79/hacker')
  expect(result.signals.find(({ validatorId }) => validatorId === 'global.ip_address')?.title).toBe('Lleva a una IP, no a un dominio')
  expect(result).toMatchObject({ level: 'caution', score: 65, reportable: null })
  expect(fetch.mock.calls.some(([input]) => String(input).includes('rdap'))).toBe(false)
})

test('the link kept for the history drops its query and fragment, also inside a message', async () => {
  expect((await checkUrl('https://www.tienda.shop/pago?correo=ana@mail.com#tarjeta')).link).toBe('https://www.tienda.shop/pago')
  expect((await checkUrl('Paga hoy en https://tienda.shop/p?id=7 por favor')).link).toBe('https://tienda.shop/p')
  expect((await checkUrl('Hola, ¿cómo estás?')).link).toBeNull()
})
