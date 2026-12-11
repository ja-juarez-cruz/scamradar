import { expect, test } from 'vitest'
import type { CheckContext } from '../engine/types.ts'
import validator from '../packs/mx/validators/payment_patterns.ts'

const check = (input: string, locale: CheckContext['locale'] = 'es') =>
  validator.run({ input, type: 'text', locale, hints: [], protectedDomains: [], signal: new AbortController().signal })

test('the classic marketplace scam adds up all its signs', async () => {
  const finding = await check('Pantalla Samsung con 70% de descuento, SOLO HOY. Depósita en Oxxo a esta tarjeta')
  expect(finding.title).toBe('Pide un depósito en OXXO')
  expect(finding.detail).toContain('descuento de 70%')
  expect(finding.detail).toContain('presión de tiempo')
  expect(finding.risk).toBeGreaterThan(0.7)
})

test('recognizes payments to a person', async () => {
  for (const text of ['Hazme la transferencia SPEI a mi cuenta', 'te paso la CLABE para que deposites a la cuenta personal', 'te mando un retiro sin tarjeta']) {
    expect((await check(text)).title, text).toBe('Pide pagar a una persona')
  }
})

test('speaks English and recognizes "off"', async () => {
  const finding = await check('Only today: 60% OFF, quedan pocas piezas', 'en')
  expect(finding.title).toBe('It offers 60% off')
  expect(finding.detail).toContain('time pressure')
})

test('ordinary messages do not raise anything, and silence proves little', async () => {
  for (const text of ['Nos vemos en el Oxxo de la esquina', 'El 60% de los clientes lo recomienda', 'Te deposito mañana la renta como siempre', 'Descuento de 10% para estudiantes']) {
    expect(await check(text), text).toMatchObject({ risk: 0, confidence: 0.3 })
  }
})
