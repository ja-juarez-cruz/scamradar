import { expect, test } from 'vitest'
import instructions from './fixtures/radar-mx-instrucciones.txt?raw'
import messy from './fixtures/radar-mx-desordenado.txt?raw'
import { domainOf, nameFromUrl, parseProposal, siteUrl } from './sites.ts'

test('proposed sites are completed to https, and anything else is refused', () => {
  expect(siteUrl('falabella.com.co')).toBe('https://falabella.com.co/')
  expect(siteUrl(' https://www.gob.pe/denuncia ')).toBe('https://www.gob.pe/denuncia')
  for (const bad of ['http://falabella.com.co', 'localhost', 'javascript:alert(1)', 'https://user@bank.com', 'no es un sitio', '192.168.1.1', 'tienda.com:8080']) {
    expect(siteUrl(bad), bad).toBeNull()
  }
})

test('names come from the address, without www or the country suffix', () => {
  expect(nameFromUrl('https://www.falabella.com.co/')).toBe('Falabella')
  expect(nameFromUrl('https://mercado-libre.com.mx/')).toBe('Mercado Libre')
  expect(nameFromUrl('https://sat.gob.mx/')).toBe('SAT')
  expect(nameFromUrl('https://tienda.exito.com/')).toBe('Exito')
})

test('a list written with the instructions keeps every brand, place to report and scam', () => {
  const parsed = parseProposal(instructions)
  expect(parsed.brands).toHaveLength(30)
  expect(parsed.brands[0]).toEqual({ name: 'Liverpool', url: 'https://liverpool.com.mx/' })
  // Government agencies listed as brands stay brands: scammers copy them too.
  expect(parsed.brands.map(({ name }) => name)).toEqual(expect.arrayContaining(['SAT', 'El Palacio de Hierro', 'Correos de México', 'Estafeta']))
  expect(parsed.reportSites.map(({ name }) => name)).toEqual(['CONDUSEF', 'Policía Cibernética CDMX'])
  expect(parsed.contacts).toEqual([
    { name: 'CONDUSEF', kind: 'phone', value: '55 5340 0999' },
    { name: 'Policía Cibernética CDMX', kind: 'phone', value: '55 5242 5100 ext. 5086' },
    { name: 'Policía Cibernética CDMX', kind: 'email', value: 'policia.cibernetica@ssc.cdmx.gob.mx' },
    { name: 'Guardia Nacional', kind: 'phone', value: '088' },
  ])
  expect(parsed.notes).toHaveLength(6)
  expect(parsed.flagged).toEqual([])
})

test('a messy file still gives the sites, the numbers to call and the warnings', () => {
  const parsed = parseProposal(messy)
  const brands = Object.fromEntries(parsed.brands.map(({ name, url }) => [new URL(url).hostname, name]))
  expect(brands).toMatchObject({
    'www.liverpool.com.mx': 'Liverpool',
    'coppel.com': 'Coppel',
    'bancoppel.com': 'Bancoppel',
    'www.elektra.com.mx': 'Elektra',
    'www.walmart.com.mx': 'Walmart',
    'www.mercadolibre.com.mx': 'Mercado libre',
    'bbva.mx': 'BBVA',
    'banorte.com': 'Banorte',
    'citibanamex.com': 'BANAMEX',
    'bancoazteca.com.mx': 'Banco azteca',
    'sat.gob.mx': 'SAT',
    'cfe.mx': 'CFE',
  })
  // The tracking code is dropped, and http becomes https.
  expect(parsed.brands.find(({ url }) => url.includes('mercadolibre'))?.url).toBe('https://www.mercadolibre.com.mx/ofertas')
  expect(parsed.brands.find(({ url }) => url.includes('walmart'))?.url).toBe('https://www.walmart.com.mx/')
  // The site the text calls fake is never proposed as official.
  expect(parsed.flagged).toEqual(['liverpool-ofertas.shop'])
  expect(parsed.brands.some(({ url }) => url.includes('liverpool-ofertas'))).toBe(false)
  expect(parsed.brands).toHaveLength(15)
  expect(parsed.reportSites).toEqual([{ name: 'Condusef', url: 'https://phpapps.condusef.gob.mx/fraudes_financieros/index.php' }])
  expect(parsed.contacts.map(({ name, value }) => `${name}: ${value}`)).toEqual([
    'CONDUSEF: 55-5340-0999',
    'Policía cibernética CDMX: 5552425100 ext. 5086',
    'Policía cibernética CDMX: policia.cibernetica@ssc.cdmx.gob.mx',
    'Emergencias: 911',
    'Denuncia anónima: 089',
    'Guardia Nacional: 088',
  ])
  // A scammer's number is a warning, not a place to call.
  expect(parsed.contacts.some(({ value }) => value.includes('9876'))).toBe(false)
  expect(parsed.notes.join('\n')).toContain('55 9876 5432')
  expect(parsed.notes.join('\n')).toContain('OXXO')
  expect(parsed.notes.join('\n')).not.toMatch(/iPhone$|jajaja|saludos/m)
})

test('a CSV with a type column reads back, as Excel or Google Sheets save it', () => {
  const sheets = 'tipo,nombre,sitio,telefono_o_correo\nmarca,Coppel,coppel.com,\nmarca,"Banco Azteca, S.A.",bancoazteca.com.mx,\ndenuncia,CONDUSEF,condusef.gob.mx,55 5340 0999\ndenuncia,Guardia Nacional,,088\nestafa,"Piden depósito en OXXO, a una tarjeta",,\n,,,\n'
  const excel = '﻿tipo;nombre;sitio;telefono_o_correo\r\nmarca;Coppel;coppel.com;\r\ndenuncia;CONDUSEF;condusef.gob.mx;55 5340 0999\r\n'
  const parsed = parseProposal(sheets)
  expect(parsed.brands).toEqual([
    { name: 'Coppel', url: 'https://coppel.com/' },
    { name: 'Banco Azteca S.A', url: 'https://bancoazteca.com.mx/' },
  ])
  expect(parsed.reportSites).toEqual([{ name: 'CONDUSEF', url: 'https://condusef.gob.mx/' }])
  expect(parsed.contacts.map(({ name, value }) => `${name}: ${value}`)).toEqual(['CONDUSEF: 55 5340 0999', 'Guardia Nacional: 088'])
  expect(parsed.notes).toEqual(['Piden depósito en OXXO, a una tarjeta'])
  expect(parseProposal(excel).contacts).toHaveLength(1)
})


test('a store domain is read however it was typed', () => {
  expect(domainOf('https://www.MiTienda.com.mx/ofertas?x=1')).toBe('mitienda.com.mx')
  expect(domainOf(' animall.com.mx ')).toBe('animall.com.mx')
  expect(domainOf('tienda')).toBeNull()
  expect(domainOf('')).toBeNull()
  expect(domainOf('mi tienda.com')).toBeNull()
})
