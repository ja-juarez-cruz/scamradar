import { afterEach, expect, test } from 'vitest'
import { app, votesService } from '../app.ts'
import { clearRadarVotes, radarVotes } from '../lib/radar-votes.ts'

const original = votesService.load
afterEach(() => {
  votesService.load = original
  clearRadarVotes()
})

test('keeps only well-formed counts, and asks the database once per 5 minutes', async () => {
  let calls = 0
  const rpc = async () => {
    calls++
    return { data: [{ country: 'CO', people: 12 }, { country: 'pe', people: 1 }, { country: 'AR', people: '3' }, null], error: null }
  }
  expect(await radarVotes(rpc)).toEqual([{ country: 'CO', people: 12 }])
  await radarVotes(rpc)
  expect(calls).toBe(1)
})

test('without a backend there are no counts, and a failure is not cached', async () => {
  expect(await radarVotes(undefined)).toEqual([])
  await expect(radarVotes(async () => ({ data: null, error: { code: 'x' } }))).rejects.toThrow('radar_votes failed')
  expect(await radarVotes(async () => ({ data: [{ country: 'CL', people: 2 }], error: null }))).toEqual([{ country: 'CL', people: 2 }])
})

test('GET /api/radar-votes answers the counts, or 503 when the database fails', async () => {
  votesService.load = async () => [{ country: 'CO', people: 4 }]
  const ok = await app.request('/api/radar-votes')
  expect(await ok.json()).toEqual([{ country: 'CO', people: 4 }])
  votesService.load = async () => { throw new Error('down') }
  expect((await app.request('/api/radar-votes')).status).toBe(503)
})
