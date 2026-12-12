import { expect, test } from 'vitest'
import { createReportsValidator } from '../lib/community-reports.ts'
import { reportTarget, socialTarget } from '../lib/shared-platforms.ts'
import { urlContext } from './helpers.ts'

const counting = (count: number) => {
  const asked: unknown[] = []
  const validator = createReportsValidator(() => async (name, args) => {
    asked.push([name, args])
    return { data: count, error: null }
  })
  return { validator, asked }
}

const target = (link: string) => reportTarget(new URL(link))
const social = (link: string) => socialTarget(new URL(link))

test('a report is about one site, never a whole social network', () => {
  expect(target('https://www.Animal1.com.mx/x')).toEqual({ target: 'animal1.com.mx', kind: 'site' })
  expect(target('https://ofertas.mi-tienda.vercel.app')).toEqual({ target: 'ofertas.mi-tienda.vercel.app', kind: 'site' })
  expect(target('https://facebook.com')).toBeNull()
  expect(target('https://bit.ly/abc')).toBeNull()
  expect(target('http://192.168.0.1/')).toBeNull()
})

test('on a social network a report is about one page, profile or listing, however the link was shared', () => {
  expect(target('https://www.facebook.com/Servientrega.ms?__cft__[0]=AZgu9&__tn__=-]K*F')).toEqual({ target: 'facebook.com/servientrega.ms', kind: 'social' })
  expect(social('https://m.facebook.com/servientrega.ms/posts/123')).toBe('facebook.com/servientrega.ms')
  expect(social('https://web.facebook.com/Servientrega.ms/')).toBe('facebook.com/servientrega.ms')
  expect(social('https://www.facebook.com/profile.php?id=100089123456789')).toBe('facebook.com/id/100089123456789')
  expect(social('https://www.facebook.com/people/Eduardin-Angs/100089123456789/')).toBe('facebook.com/id/100089123456789')
  expect(social('https://www.facebook.com/p/Guapisima-100089123456789/')).toBe('facebook.com/id/100089123456789')
  expect(social('https://www.facebook.com/Tienda-Ropa-123456789012')).toBe('facebook.com/id/123456789012')
  expect(social('https://www.facebook.com/marketplace/item/1234567890123456/?ref=search')).toBe('facebook.com/marketplace/item/1234567890123456')
  expect(social('https://www.instagram.com/Guapisima.Tienda/')).toBe('instagram.com/guapisima.tienda')
  expect(social('https://www.instagram.com/stories/guapisima.tienda/3312')).toBe('instagram.com/guapisima.tienda')
  expect(social('https://www.tiktok.com/@tienda.mx/video/7312')).toBe('tiktok.com/@tienda.mx')
  // Share links, posts, groups and short links do not say whose they are.
  for (const link of [
    'https://www.facebook.com/share/1AbCdEf/', 'https://www.facebook.com/groups/ventas', 'https://www.facebook.com/marketplace/',
    'https://www.facebook.com/photo.php?fbid=1', 'https://l.facebook.com/l.php?u=x', 'https://fb.me/abc', 'https://www.instagram.com/p/C1abc/',
    'https://www.instagram.com/', 'https://vm.tiktok.com/ZMabc/', 'https://www.tiktok.com/', 'https://www.facebook.com/a',
  ]) expect(social(link), link).toBeNull()
})

test('reports on a social account count the same way, and are about that account only', async () => {
  const { validator, asked } = counting(3)
  expect(await validator.run(urlContext('https://www.instagram.com/guapisima.tienda/'))).toMatchObject({
    risk: 0.75, confidence: 0.8, title: '3 personas reportaron esta cuenta',
  })
  expect(asked).toEqual([['report_count', { target: 'instagram.com/guapisima.tienda' }]])
  expect(await counting(0).validator.run(urlContext('https://www.facebook.com/tienda.ropa'))).toMatchObject({ risk: 0, title: 'Nadie ha reportado esta cuenta' })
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
  expect(await counting(3).validator.run(urlContext('https://www.facebook.com/share/1AbCdEf/'))).toMatchObject({ status: 'no_data' })
  const failing = createReportsValidator(() => async () => ({ data: null, error: { code: 'DB_UNAVAILABLE' } }))
  await expect(failing.run(urlContext('https://animal1.com.mx'))).rejects.toThrow('report_count failed')
})
