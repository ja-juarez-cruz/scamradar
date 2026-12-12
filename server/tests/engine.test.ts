import { afterEach, expect, test, vi } from 'vitest'
import { parseInput, suggestPacks } from '../engine/input.ts'
import { buildRegistry, registry, withoutDisabled } from '../engine/registry.ts'
import { runCheck } from '../engine/runner.ts'
import { computeLevel, computeScore, type ScoredSignal } from '../engine/scoring.ts'
import type { Finding, InputType, Manifest } from '../engine/types.ts'
import { fakePack, finding } from './helpers.ts'

afterEach(() => vi.restoreAllMocks())

const scored = (over: Partial<Finding>, weight = 0.5, inputs: InputType[] = ['url']): ScoredSignal => ({
  signal: { validatorId: 'x', pack: 'global', ...finding(over) }, weight, inputs,
})

test('evidence adds up and a clean check never lowers the score', () => {
  expect(computeScore([scored({ risk: 1 })])).toBe(50)
  expect(computeScore([scored({ risk: 1 }), scored({ risk: 1 })])).toBe(75)
  expect(computeScore([scored({ risk: 1 }), scored({ risk: 0 })])).toBe(50)
})

test('a critical signal forces at least 85, and failed signals do not count', () => {
  expect(computeScore([scored({ risk: 0.1, critical: true })])).toBe(85)
  expect(computeScore([scored({ risk: 1, status: 'error' })])).toBe(0)
})

test('levels follow the thresholds', () => {
  const sure = [scored({})]
  expect([34, 35, 69, 70].map((score) => computeLevel(score, sure, 'url'))).toEqual(['low', 'caution', 'caution', 'high'])
})

test('without solid data the level is inconclusive, never low', () => {
  expect(computeLevel(0, [], 'url')).toBe('inconclusive')
  expect(computeLevel(0, [scored({ confidence: 0.3 })], 'url')).toBe('inconclusive')
  expect(computeLevel(0, [scored({ status: 'no_data', risk: null })], 'url')).toBe('inconclusive')
  // A safe link inside a message does not make the message safe.
  expect(computeLevel(0, [scored({})], 'text')).toBe('inconclusive')
})

test.each([
  ['https://liverpol-ofertas.shop/tenis', 'url', 'liverpol-ofertas.shop'],
  ['liverpol-ofertas.shop/tenis', 'url', 'liverpol-ofertas.shop'],
  ['https://liverpool.com.mx@malo.shop/', 'url', 'malo.shop'],
  ['http://192.0.2.7/pago', 'url', '192.0.2.7'],
  ['Oferta hoy: (https://malo.shop/a). ¡Corre!', 'text', 'malo.shop'],
  ['+52 55 1234 5678', 'phone', undefined],
  ['Escribe a ventas@tienda.com', 'text', undefined],
  ['ventas@tienda.com', 'text', undefined],
  ['Deposita hoy en OXXO', 'text', undefined],
  ['javascript:alert(1)', 'text', undefined],
])('parses %s', (input, type, host) => {
  const parsed = parseInput(input)
  expect(parsed.type).toBe(type)
  expect(parsed.url?.hostname).toBe(host)
})

test('suggests Mexico from the domain, phone, currency or an imitated brand', () => {
  const suggest = (input: string) => suggestPacks(parseInput(input), registry.values())
  for (const input of ['tienda.com.mx', '+52 55 1234 5678', 'Cuesta 500 MXN', 'liverpol-ofertas.shop']) {
    expect(suggest(input), input).toEqual(['mx'])
  }
  expect(suggest('example.com')).toEqual([])
})

test('the registry rejects a pack that declares a validator it does not have', () => {
  const manifest = { pack_id: 'zz', validators: [{ id: 'zz.missing', inputs: ['url'], weight: 1 }] } as unknown as Manifest
  expect(() => buildRegistry({ '../packs/zz/manifest.json': manifest }, {}, {})).toThrow('zz.missing')
})

test('a validator that throws or hangs does not break the check', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const result = await runCheck({
    input: 'https://secreto.shop', packs: ['broken', 'slow'], locale: 'es', timeoutMs: 20,
    registry: new Map([
      fakePack('global', async () => finding({ risk: 1 }), true),
      fakePack('broken', async () => { throw new Error('boom') }),
      fakePack('slow', () => new Promise(() => {})),
    ]),
  })
  expect(result.signals.map(({ status }) => status)).toEqual(['ok', 'error', 'error'])
  expect(result).toMatchObject({ score: 50, degraded: true, level: 'caution' })
  expect(JSON.stringify(log.mock.calls)).not.toContain('secreto')
})

test('only the chosen packs run, and the global score is kept apart', async () => {
  const packs = new Map([
    fakePack('global', async () => finding({ risk: 1 }), true),
    fakePack('mx', async () => finding({ risk: 1 })),
  ])
  const base = { input: 'https://a.shop', locale: 'es' as const, registry: packs }
  expect(await runCheck({ ...base, packs: [] })).toMatchObject({ score: 50, scoreGlobalOnly: 50, packs: ['global'] })
  expect(await runCheck({ ...base, packs: ['mx'] })).toMatchObject({ score: 75, scoreGlobalOnly: 50, packs: ['global', 'mx'] })
})

test('a country radar can be switched off by name, but the global one cannot', () => {
  const all = [...registry.keys()]
  expect([...withoutDisabled(registry, ' MX ').keys()]).toEqual(all.filter((id) => id !== 'mx'))
  expect([...withoutDisabled(registry, 'global,xx').keys()]).toEqual(all)
  expect([...withoutDisabled(registry).keys()]).toEqual(all)
})
