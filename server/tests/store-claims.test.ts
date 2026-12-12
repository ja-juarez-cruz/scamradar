import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { app, storeLimiter, storeService } from '../app.ts'
import { isLocalAddress } from '../lib/local-address.ts'
import { answersHttps, checkClaim, isPublicDomain, type SiteProbe, type StoreClaim } from '../lib/store-claims.ts'

const claim: StoreClaim = { id: 7, domain: 'animall.com.mx', code: 'scamradar-verify=abc', status: 'waiting' }
const probe = (over: Partial<SiteProbe> = {}): SiteProbe => ({
  isPublic: async () => true, proof: async () => 'file', https: async () => true, listed: async () => false, ...over,
})
const rpcCalls: unknown[] = []
const rpc = async (name: string, args: Record<string, unknown>) => {
  rpcCalls.push({ name, args })
  return { data: true, error: null }
}

beforeEach(() => {
  rpcCalls.length = 0
})

test('addresses inside a network or the cloud are local, public ones are not', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.10', '::1', 'fd00::1', '::ffff:127.0.0.1']) expect(isLocalAddress(ip), ip).toBe(true)
  for (const ip of ['8.8.8.8', '2606:4700::1111', '::ffff:8.8.8.8']) expect(isLocalAddress(ip), ip).toBe(false)
})

test('a domain that points anywhere local is never fetched', async () => {
  expect(await isPublicDomain('a.mx', async () => [{ address: '93.184.216.34', family: 4 }])).toBe(true)
  expect(await isPublicDomain('a.mx', async () => [{ address: '93.184.216.34', family: 4 }, { address: '10.0.0.1', family: 4 }])).toBe(false)
  expect(await isPublicDomain('a.mx', async () => { throw new Error('ENOTFOUND') })).toBe(false)
})

test('any answer from the site itself counts as answering, without following redirects', async () => {
  let options: RequestInit | undefined
  const fetcher = (async (_url: string, init?: RequestInit) => { options = init; return new Response(null, { status: 301 }) }) as typeof fetch
  expect(await answersHttps('a.mx', fetcher)).toBe(true)
  expect(options?.redirect).toBe('manual')
  expect(await answersHttps('a.mx', (async () => { throw new Error('refused') }) as typeof fetch)).toBe(false)
  expect(await answersHttps('a.mx', (async () => new Response(null, { status: 503 })) as typeof fetch)).toBe(false)
})

test('a claim with its code published goes to review; one without stays waiting', async () => {
  expect(await checkClaim(claim, 'u1', rpc, probe())).toEqual({ status: 'proved', proof: 'file', https: true, listed: false })
  expect(rpcCalls).toEqual([{ name: 'mark_store_proved', args: { claim: 7, owner: 'u1', method: 'file' } }])

  rpcCalls.length = 0
  expect(await checkClaim(claim, 'u1', rpc, probe({ proof: async () => null }))).toMatchObject({ status: 'waiting', proof: null })
  expect(await checkClaim(claim, 'u1', rpc, probe({ listed: async () => true }))).toMatchObject({ status: 'waiting', listed: true })
  expect(await checkClaim(claim, 'u1', rpc, probe({ https: async () => false }))).toMatchObject({ status: 'waiting', https: false })
  expect(rpcCalls).toEqual([])
})

test('a local domain, or a claim already decided, is not looked at', async () => {
  let looked = false
  const watch = probe({ proof: async () => { looked = true; return 'dns' } })
  expect(await checkClaim(claim, 'u1', rpc, { ...watch, isPublic: async () => false })).toMatchObject({ status: 'waiting', proof: null })
  expect(await checkClaim({ ...claim, status: 'verified' }, 'u1', rpc, watch)).toMatchObject({ status: 'verified' })
  expect(looked).toBe(false)
})

describe('POST /api/store-check', () => {
  const original = { ...storeService }
  const checked: unknown[] = []
  beforeEach(() => {
    storeLimiter.clear()
    checked.length = 0
    Object.assign(storeService, {
      verifyUser: async (token: string) => (token === 'good' ? 'u1' : token === 'alias' ? 'alias' : null),
      loadClaim: async (_token: string, id: number) => (id === 7 ? claim : null),
      checkClaim: async (found: StoreClaim, owner: string) => {
        checked.push({ found, owner })
        return { status: 'proved', proof: 'dns', https: true, listed: false }
      },
    })
  })
  afterEach(() => {
    Object.assign(storeService, original)
  })
  const post = (body: unknown, token?: string) => app.request('/api/store-check', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  })

  test('only a signed-in owner checks their own claim', async () => {
    expect((await post({ id: 7 })).status).toBe(401)
    expect((await post({ id: 7 }, 'bad')).status).toBe(401)
    expect((await post({ id: 7 }, 'alias')).status).toBe(403)
    expect((await post({ id: 'x' }, 'good')).status).toBe(400)
    expect((await post({ id: 8 }, 'good')).status).toBe(404)
    const response = await post({ id: 7 }, 'good')
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ status: 'proved', proof: 'dns', https: true, listed: false })
    expect(checked).toEqual([{ found: claim, owner: 'u1' }])
  })

  test('each person gets 5 checks in a row', async () => {
    for (let i = 0; i < 5; i++) expect((await post({ id: 7 }, 'good')).status).toBe(200)
    const limited = await post({ id: 7 }, 'good')
    expect(limited.status).toBe(429)
    expect(limited.headers.get('retry-after')).toBeTruthy()
  })
})
