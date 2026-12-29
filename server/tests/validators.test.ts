import { domainToASCII } from 'node:url'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { matchBrand } from '../lib/brands.ts'
import { clearRdapCache } from '../lib/rdap.ts'
import globalBrands from '../packs/global/data/brands.json'
import domainAge, { createDomainAgeValidator } from '../packs/global/validators/domain_age.ts'
import globalBrand from '../packs/global/validators/brand_typosquat.ts'
import mxBrands from '../packs/mx/data/mx_brands.json'
import mxBrand from '../packs/mx/validators/brand_typosquat.ts'
import { daysAgo, mockRdap, urlContext } from './helpers.ts'

beforeEach(clearRdapCache)
afterEach(() => vi.unstubAllGlobals())

test.each([
  ['www.liverpool.com.mx', 'official'],
  ['liverpol-ofertas.shop', 'typo'],
  ['liverpool-ofertas.shop', 'name'],
  ['liverpool.com.mx.ofertas.shop', 'name'],
  ['c0ppel.shop', 'lookalike'],
  [domainToASCII('\u0441oppel.shop'), 'lookalike'], // Cyrillic "с",
  ['mercado-libre-ofertas.shop', 'contains'],
  ['citas.sat.gob.mx', 'official'],
])('mx: %s is %s', (host, kind) => {
  expect(matchBrand(host, mxBrands)?.kind).toBe(kind)
})

test.each(['example.com', 'copper.com', 'liverpoolfc.com', 'imss.bienestar.gob.mx', '192.0.2.7'])('mx: %s is not an imitation', (host) => {
  expect(matchBrand(host, mxBrands)).toBeNull()
})

test('no official domain of one brand is reported as an imitation of another', () => {
  const all = [...globalBrands, ...mxBrands]
  for (const domain of all.flatMap((brand) => brand.domains)) {
    for (const list of [globalBrands, mxBrands]) {
      const kind = matchBrand(domain, list)?.kind ?? 'official'
      expect(kind, domain).toBe('official')
    }
  }
})

test('brand validators explain an imitation and stay humble when nothing matches', async () => {
  const bad = await mxBrand.run(urlContext('https://liverpol-ofertas.shop'))
  expect(bad).toMatchObject({ status: 'ok', risk: 0.9, title: 'La dirección se parece a Liverpool' })
  expect(bad.detail).toContain('liverpool.com.mx')
  expect((await mxBrand.run(urlContext('https://example.com'))).confidence).toBeLessThan(0.7)
})

test('being on Facebook does not count as a safe brand domain', async () => {
  expect((await globalBrand.run(urlContext('https://facebook.com/tienda'))).confidence).toBeLessThan(0.7)
})

test.each([[6, 0.9], [60, 0.7], [120, 0.5], [300, 0.3], [400, 0.1], [4000, 0]])('a domain %i days old has risk %f', async (days, risk) => {
  mockRdap({ registered: daysAgo(days) })
  expect(await domainAge.run(urlContext('https://www.tienda.shop/x'))).toMatchObject({ status: 'ok', risk })
})

test('domain age asks for the registrable domain only, and caches it', async () => {
  const fetch = mockRdap({ registered: daysAgo(6) })
  const first = await domainAge.run(urlContext('https://www.pagos.tienda.shop/x?correo=ana'))
  await domainAge.run(urlContext('https://tienda.shop'))
  expect(first.title).toBe('Dominio creado hace 6 días')
  expect(fetch.mock.calls.map(([target]) => String(target))).toEqual(['https://data.iana.org/rdap/dns.json', 'https://rdap.test/domain/tienda.shop'])
})

test('domain age has no data for unknown domains, hidden dates or TLDs without RDAP', async () => {
  mockRdap({ status: 404 })
  const gone = createDomainAgeValidator(async () => false)
  expect(await gone.run(urlContext('https://no-existe.shop'))).toMatchObject({ status: 'ok', risk: 0.9, confidence: 0.8, title: 'El dominio no existe' })
  const answering = createDomainAgeValidator(async () => true)
  expect((await answering.run(urlContext('https://muy-nuevo.shop'))).status).toBe('no_data')
  expect((await gone.run(urlContext('https://inventado.mx'))).title).toBe('El dominio no existe')
  expect((await answering.run(urlContext('https://tienda.mx'))).status).toBe('no_data')
  mockRdap({})
  expect((await domainAge.run(urlContext('https://sin-fecha.shop'))).status).toBe('no_data')
  expect((await domainAge.run(urlContext('https://tienda.mx'))).status).toBe('no_data')
})

test('domain age does not judge shared platforms or IP addresses, and asks nobody', async () => {
  const fetch = mockRdap({ registered: daysAgo(6000) })
  for (const link of ['https://instagram.com/tienda', 'https://tienda.vercel.app', 'http://192.0.2.7/']) {
    expect((await domainAge.run(urlContext(link))).status, link).toBe('no_data')
  }
  expect(fetch).not.toHaveBeenCalled()
})

test('a registry failure is an error, not a clean result', async () => {
  mockRdap({ status: 503 })
  await expect(createDomainAgeValidator(async () => true).run(urlContext('https://tienda.shop'))).rejects.toThrow('503')
})

test('when the registry is busy, DNS still tells that a domain does not exist', async () => {
  mockRdap({ status: 429 })
  const gone = createDomainAgeValidator(async () => false)
  expect(await gone.run(urlContext('https://c0ppel.shop'))).toMatchObject({ status: 'ok', risk: 0.9, title: 'El dominio no existe' })
})

test('a link to a bare IP is a warning sign, but a local address is not a store', async () => {
  const ip = (await import('../packs/global/validators/ip_address.ts')).default
  const found = await ip.run(urlContext('http://123.234.235.79/hacker'))
  expect(found).toMatchObject({ status: 'ok', risk: 0.9, title: 'Lleva a una IP, no a un dominio' })
  // Written as one number, the browser still opens 123.234.235.79.
  expect((await ip.run(urlContext('http://2078993231/x'))).detail).toContain('123.234.235.79')
  expect((await ip.run(urlContext('http://[2001:db8::1]/login'))).risk).toBe(0.9)
  for (const local of ['http://192.168.1.1/', 'http://127.0.0.1:8080/', 'http://[::1]/']) {
    expect((await ip.run(urlContext(local))).risk, local).toBeNull()
  }
  expect((await ip.run(urlContext('https://coppel.com/'))).quiet).toBe(true)
  expect((await domainAge.run(urlContext('http://123.234.235.79/hacker'))).quiet).toBe(true)
})
