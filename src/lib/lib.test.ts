import { expect, test } from 'vitest'
import type { CheckResult } from '../../server/engine/types.ts'
import { hasEmailAlias, PASSWORD_RULES, strongPassword } from './account.ts'
import { encodeInput, readEvents } from './api.ts'
import { chooseLocale } from './i18n.ts'
import { proposalUrl } from './proposal.ts'
import { complaintSummary, defang, shareText, telHref } from './summary.ts'

test('uses the saved language, then the browser, then English', () => {
  expect(chooseLocale('en', 'es-MX')).toBe('en')
  expect(chooseLocale(null, 'es-MX')).toBe('es')
  expect(chooseLocale(null, 'ES')).toBe('es')
  expect(chooseLocale(null, 'fr-FR')).toBe('en')
  expect(chooseLocale('pt', 'et-EE')).toBe('en')
})

test('encodes accents and symbols the way the server reads them', () => {
  const text = 'Depósito ¡hoy! → https://a.shop/?x=1&y=ñ'
  const encoded = encodeInput(text)
  expect(encoded).toMatch(/^[\w-]+$/)
  const bytes = Uint8Array.from(atob(encoded.replaceAll('-', '+').replaceAll('_', '/')), (char) => char.charCodeAt(0))
  expect(new TextDecoder().decode(bytes)).toBe(text)
})

test('reads events even when the network cuts a line, or a letter, in half', async () => {
  const bytes = new TextEncoder().encode('{"event":"start","checks":[{"label":"Antigüedad"}]}\n{"event":"result","result":{}}\n')
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
  const events = []
  for await (const event of readEvents(body)) events.push(event)
  expect(events).toEqual([{ event: 'start', checks: [{ label: 'Antigüedad' }] }, { event: 'result', result: {} }])
})

test('shared text has no clickable link, but the complaint keeps the exact address', () => {
  const result = {
    input: 'https://c0ppel.shop/pago', score: 72, level: 'high', headline: 'Don’t pay yet',
    signals: [{ status: 'ok', risk: 0.9, title: 'Alert', detail: 'Why.' }, { status: 'ok', risk: 0, title: 'Clean', detail: 'Fine.' }],
  } as unknown as CheckResult
  expect(defang('Mira https://a.b.shop. Hoy')).toBe('Mira a[.]b[.]shop. Hoy')
  expect(shareText(result, 'en')).not.toContain('c0ppel.shop')
  const summary = complaintSummary(result, 'en', new Date())
  expect(summary).toContain('https://c0ppel.shop/pago')
  expect(summary).toContain('Alert')
  expect(summary).not.toContain('Clean')
})

test('the proposal opens a GitHub issue with the questions written', () => {
  const url = new URL(proposalUrl('https://github.com/owner/name', 'es'))
  expect(url.pathname).toBe('/owner/name/issues/new')
  expect(url.searchParams.get('title')).toBe('Nuevo radar: ')
  expect(url.searchParams.get('body')).toContain('## Dónde denunciar')
})

test('phone links dial the extension after a pause', () => {
  expect(telHref('55 5242 5100 ext. 5086')).toBe('tel:5552425100,5086')
  expect(telHref('088')).toBe('tel:088')
  expect(telHref('+52 55 5340 0999')).toBe('tel:+525553400999')
})


test('an email with a +alias is recognized; a plain one, or a + elsewhere, is not', () => {
  expect(hasEmailAlias('ana+radar@gmail.com')).toBe(true)
  expect(hasEmailAlias('ana+@gmail.com')).toBe(true)
  expect(hasEmailAlias('ana@gmail.com')).toBe(false)
  expect(hasEmailAlias('ana.lopez@empresa.com.mx')).toBe(false)
})

test('a new password needs every rule', () => {
  expect(strongPassword('Mi-Clave-2026!')).toBe(true)
  expect(strongPassword('Contraseña1#')).toBe(true)
  expect(strongPassword('mi-clave-2026!')).toBe(false)
  expect(strongPassword('Mi-Clave!')).toBe(false)
  expect(strongPassword('MiClave2026')).toBe(false)
  expect(strongPassword('Ab1!')).toBe(false)
  expect(PASSWORD_RULES.symbol('abc def')).toBe(false)
})
