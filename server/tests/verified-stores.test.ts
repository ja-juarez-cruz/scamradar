import { expect, test } from 'vitest'
import type { VerifiedStore } from '../engine/types.ts'
import { createBrandValidator, matchBrand, storesAsBrands } from '../lib/brands.ts'
import { createVerifiedStoreValidator } from '../lib/verified-stores.ts'
import { urlContext } from './helpers.ts'

const stores: VerifiedStore[] = [{ name: 'Animall', domains: ['animall.com.mx'], verified_on: '2026-12-11', proof: 'dns' }]
const validator = createVerifiedStoreValidator('mx.verified_store', { es: 'Radar México', en: 'Mexico Radar' }, stores)

test('a verified store says so, with the month it was checked', async () => {
  expect(await validator.run(urlContext('https://www.animall.com.mx/perros'))).toMatchObject({
    status: 'ok', risk: 0, confidence: 0.95,
    title: 'Tienda verificada por Radar México',
    detail: 'En diciembre 2026 comprobamos que Animall controla este sitio. Aun así, revisa cada compra.',
  })
  expect(await validator.run(urlContext('https://animall.shop'))).toMatchObject({ status: 'no_data', quiet: true })
})

test('lookalikes of a verified store are flagged, ordinary words are not', async () => {
  const brands = storesAsBrands(stores)
  expect(brands[0].keywords).toEqual(['animall'])
  for (const host of ['animal1.com.mx', 'anima11-ofertas.shop', 'animall-descuentos.com']) expect(matchBrand(host, brands)?.kind, host).toMatch(/lookalike|name/)
  for (const host of ['animal.com.mx', 'animales.mx', 'mi-animal-shop.com', 'animalia.com']) expect(matchBrand(host, brands), host).toBeNull()
  const finding = await createBrandValidator('mx.brand_typosquat', brands).run(urlContext('https://animal1.com.mx'))
  expect(finding.title).toBe('La dirección se parece a Animall')
  const own = await createBrandValidator('mx.brand_typosquat', brands).run(urlContext('https://animall.com.mx'))
  expect(own.title).toBe('No imita a las marcas de nuestra lista')
})

import { findProof, storeDomain } from '../lib/store-proof.ts'

const CODE = 'scamradar-verify=abc123'
const network = (txt: string[][], files: Record<string, Response | (() => Response)>) => ({
  txt: async () => txt,
  fetch: (async (url: URL) => {
    const answer = files[String(url)]
    return typeof answer === 'function' ? answer() : (answer ?? new Response('', { status: 404 }))
  }) as typeof fetch,
})

test('ownership is proved by a TXT record or by the file, and nothing else', async () => {
  expect(storeDomain('https://www.animall.com.mx/perros')).toBe('animall.com.mx')
  expect(await findProof('animall.com.mx', CODE, network([['v=spf1'], ['scamradar-', 'verify=abc123']], {}))).toBe('dns')
  const file = 'https://animall.com.mx/.well-known/scamradar.txt'
  expect(await findProof('animall.com.mx', CODE, network([], { [file]: () => new Response(`${CODE}\n`) }))).toBe('file')
  expect(await findProof('animall.com.mx', CODE, network([], { [file]: () => new Response('scamradar-verify=other') }))).toBeNull()
  expect(await findProof('animall.com.mx', CODE, network([], {}))).toBeNull()
})

test('a redirect to another domain cannot answer for the store', async () => {
  const file = 'https://animall.com.mx/.well-known/scamradar.txt'
  const away = network([], {
    [file]: () => new Response(null, { status: 302, headers: { location: 'https://evil.example/.well-known/scamradar.txt' } }),
    'https://evil.example/.well-known/scamradar.txt': () => new Response(CODE),
  })
  expect(await findProof('animall.com.mx', CODE, away)).toBeNull()
  const www = network([], {
    [file]: () => new Response(null, { status: 301, headers: { location: 'https://www.animall.com.mx/.well-known/scamradar.txt' } }),
    'https://www.animall.com.mx/.well-known/scamradar.txt': () => new Response(CODE),
  })
  expect(await findProof('animall.com.mx', CODE, www)).toBe('file')
})

test('a country radar can add a global brand’s local domain', async () => {
  const samsung = createBrandValidator('global.brand_typosquat', [{ name: 'Samsung', keywords: ['samsung'], domains: ['samsung.com'] }])
  expect((await samsung.run(urlContext('https://samsung.com.mx/'))).risk).toBeGreaterThan(0)
  const withMx = await samsung.run({ ...urlContext('https://www.samsung.com.mx/'), protectedDomains: ['samsung.com.mx'] })
  expect(withMx).toMatchObject({ risk: 0, confidence: 0.9, title: 'Es un dominio de Samsung' })
  expect((await samsung.run({ ...urlContext('https://samsung-ofertas.com.mx/'), protectedDomains: ['samsung.com.mx'] })).risk).toBeGreaterThan(0)
})
