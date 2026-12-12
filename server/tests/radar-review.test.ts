import { expect, test } from 'vitest'
import type { Brand } from '../engine/types.ts'
import { applyChanges, keywordFor, reviewProposals, type PackData } from '../lib/radar-review.ts'
import globalBrands from '../packs/global/data/brands.json'
import mxBrands from '../packs/mx/data/mx_brands.json'
import mxSites from '../packs/mx/data/mx_official_domains.json'
import mxResources from '../packs/mx/data/mx_resources.json'

const mx: PackData = { brands: mxBrands as Brand[], officialDomains: mxSites, resources: mxResources }

// The proposal as `db query --output json` returns it: jsonb columns as text.
const row = (brands: object[], contacts: object[] = [], report: object[] = []) => ({
  country: 'MX', brands: JSON.stringify(brands), report_to: JSON.stringify(report), contacts: JSON.stringify(contacts), scams: 'Piden depósito en OXXO',
})

test('only what the radar lacks waits for a yes; a global brand becomes its site in the country', () => {
  const review = reviewProposals([
    row(
      [{ name: 'Liverpool', url: 'https://www.liverpool.com.mx/' }, { name: 'Amazon', url: 'https://amazon.com.mx/' }, { name: 'Farmacias Guadalajara', url: 'https://www.farmaciasguadalajara.com/' }],
      [{ name: 'CONDUSEF', kind: 'phone', value: '55-5340-0999' }, { name: 'Denuncia anónima', kind: 'phone', value: '089' }, { name: 'Policía', kind: 'email', value: 'policia.cibernetica@ssc.cdmx.gob.mx' }],
      [{ name: 'Condusef', url: 'https://phpapps.condusef.gob.mx/fraudes_financieros/index.php' }],
    ),
    row([{ name: 'Amazon', url: 'https://www.amazon.com.mx/ofertas' }]),
    { ...row([{ name: 'Falabella', url: 'https://falabella.com.co/' }]), country: 'CO' },
  ], 'MX', mx, globalBrands as Brand[])

  expect(review.people).toBe(2)
  expect(review.changes).toEqual([
    { type: 'country_site', name: 'Amazon', domain: 'amazon.com.mx', votes: 2, globalBrand: 'Amazon' },
    { type: 'brand', name: 'Farmacias Guadalajara', domain: 'farmaciasguadalajara.com', votes: 1 },
    { type: 'contact', name: 'Denuncia anónima', kind: 'phone', value: '089', votes: 1 },
  ])
  expect(review.known).toEqual(expect.arrayContaining(['Liverpool (liverpool.com.mx)', 'CONDUSEF (55-5340-0999)', 'Policía (policia.cibernetica@ssc.cdmx.gob.mx)']))
  expect(review.notes).toEqual(['Piden depósito en OXXO', 'Piden depósito en OXXO'])
})

test('accepted changes land where the radar reads them', () => {
  const review = reviewProposals([row(
    [{ name: 'Amazon', url: 'https://amazon.com.mx/' }, { name: 'Farmacias Guadalajara', url: 'https://www.farmaciasguadalajara.com/' }, { name: 'Oxxo Gas', url: 'https://oxxogas.com/' }],
    [{ name: 'Denuncia anónima', kind: 'phone', value: '089' }],
  )], 'MX', mx, globalBrands as Brand[])
  const texts = { title: { es: 'Denuncia anónima', en: 'Anonymous report' }, detail: { es: 'Llama al 089.', en: 'Call 089.' } }
  const next = applyChanges(mx, review.changes.map((change) => ({ change, texts: change.type === 'contact' ? texts : undefined })))

  expect(next.officialDomains.find(({ name }) => name === 'Amazon')).toEqual({ name: 'Amazon', domains: ['amazon.com.mx'] })
  expect(next.brands.at(-2)).toEqual({ name: 'Farmacias Guadalajara', keywords: ['farmaciasguadalajara'], domains: ['farmaciasguadalajara.com'] })
  expect(next.resources.at(-1)).toEqual({ ...texts, phone: '089' })
  // Nothing else moved, and the radar given in is untouched.
  expect(next.brands).toHaveLength(mx.brands.length + 2)
  expect(mx.officialDomains.some(({ name }) => name === 'Amazon')).toBe(false)
})

test('short names match exactly, so they do not flag ordinary words', () => {
  expect(keywordFor('Banco Azteca', 'bancoazteca.com.mx')).toBe('bancoazteca')
  expect(keywordFor('Ñu', 'nu.com.mx')).toBe('nu')
  const next = applyChanges({ brands: [], officialDomains: [], resources: [] }, [{ change: { type: 'brand', name: 'Nu', domain: 'nu.com.mx', votes: 1 } }])
  expect(next.brands[0]).toMatchObject({ keywords: ['nu'], exact: true })
})
