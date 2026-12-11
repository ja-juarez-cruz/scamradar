import { expect, test } from 'vitest'
import type { CheckContext } from '../engine/types.ts'
import { parseInput } from '../engine/input.ts'
import validator, { findMexicanNumber, mexicanNumber } from '../packs/mx/validators/condusef_phone.ts'

const check = (input: string, locale: CheckContext['locale'] = 'es') => {
  const { type } = parseInput(input)
  return validator.run({ input, type, locale, hints: [], protectedDomains: [], signal: new AbortController().signal })
}

test('reads Mexican numbers however they are written', () => {
  for (const written of ['5512345678', '55 1234 5678', '(55) 1234-5678', '+52 55 1234 5678', '+52 1 55 1234 5678', '+5215512345678']) {
    expect(mexicanNumber(written), written).toBe('5512345678')
  }
  expect(mexicanNumber('+1 415 555 1234')).toBeNull()
  expect(mexicanNumber('+44 20 7946 0958')).toBeNull()
})

test('finds the number inside a message, but not inside a card number or a CLABE', () => {
  expect(findMexicanNumber('Hola, soy de tu banco, llámame al 33 1234 5678 hoy')).toBe('3312345678')
  expect(findMexicanNumber('Deposita a la tarjeta 4152 3134 5678 9012')).toBeNull()
  expect(findMexicanNumber('CLABE 012180001234567891')).toBeNull()
  expect(findMexicanNumber('Precio $1,299.00, envío gratis')).toBeNull()
})

test('a Mexican phone gives the CONDUSEF links, with the number ready to report', async () => {
  const finding = await check('+52 55 1234 5678')
  expect(finding.info).toBe(true)
  expect(finding.risk).toBeNull()
  expect(finding.status).toBe('no_data')
  expect(finding.title).toBe('Consulta el 55 1234 5678 en CONDUSEF')
  expect(finding.links?.map(({ url }) => url)).toEqual([
    'https://herramientaconsultayreporta.condusef.gob.mx/consultar-numero',
    'https://herramientaconsultayreporta.condusef.gob.mx/reportar-numero?phone_number=5512345678',
  ])
})

test('says it calmly in English too, with 3-digit area codes', async () => {
  const finding = await check('Call me at 222 123 4567', 'en')
  expect(finding.title).toBe('Look up 222 123 4567 at CONDUSEF')
})

test('stays out of sight when there is no Mexican number', async () => {
  for (const input of ['+1 415 555 1234', 'Oferta solo hoy en https://tienda.mx']) {
    const finding = await check(input)
    expect(finding.quiet, input).toBe(true)
    expect(finding.links).toBeUndefined()
  }
})
