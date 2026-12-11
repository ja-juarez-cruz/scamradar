import { expect, test } from 'vitest'
import { createReportsValidator } from '../lib/community-reports.ts'
import { reportTarget } from '../lib/shared-platforms.ts'
import { urlContext } from './helpers.ts'

const counting = (count: number) => {
  const asked: unknown[] = []
  const validator = createReportsValidator(() => async (name, args) => {
    asked.push([name, args])
    return { data: count, error: null }
  })
  return { validator, asked }
}

test('a report is about one site, never a whole social network', () => {
  expect(reportTarget('www.Animal1.com.mx')).toBe('animal1.com.mx')
  expect(reportTarget('ofertas.mi-tienda.vercel.app')).toBe('ofertas.mi-tienda.vercel.app')
  expect(reportTarget('facebook.com')).toBeNull()
  expect(reportTarget('bit.ly')).toBeNull()
  expect(reportTarget('192.168.0.1')).toBeNull()
})

test('reports count by the number of people, and only the domain is looked up', async () => {
  const { validator, asked } = counting(0)
  expect(await validator.run(urlContext('https://www.animal1.com.mx/pago?id=7'))).toMatchObject({ risk: 0, confidence: 0.2 })
  expect(asked).toEqual([['report_count', { target: 'animal1.com.mx' }]])
  expect(await counting(1).validator.run(urlContext('https://animal1.com.mx'))).toMatchObject({ risk: 0.5, confidence: 0.5, title: '1 persona reportó este sitio' })
  expect(await counting(4).validator.run(urlContext('https://animal1.com.mx'))).toMatchObject({ risk: 0.75, confidence: 0.8, title: '4 personas reportaron este sitio' })
})

test('reports do not lower an official domain or a verified store', async () => {
  const context = { ...urlContext('https://animall.com.mx'), protectedDomains: ['animall.com.mx'] }
  expect(await counting(9).validator.run(context)).toMatchObject({ risk: 0, confidence: 0, title: 'Reportes en revisión' })
})

test('without a backend or a reportable site it says so, and a failed lookup is an error', async () => {
  expect(await createReportsValidator(() => undefined).run(urlContext('https://animal1.com.mx'))).toMatchObject({ status: 'no_data' })
  expect(await counting(3).validator.run(urlContext('https://facebook.com/tienda'))).toMatchObject({ status: 'no_data' })
  const failing = createReportsValidator(() => async () => ({ data: null, error: { code: 'DB_UNAVAILABLE' } }))
  await expect(failing.run(urlContext('https://animal1.com.mx'))).rejects.toThrow('report_count failed')
})
