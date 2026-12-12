import { backendRpc, type Rpc } from './backend.ts'
import { TtlCache } from './cache.ts'

export interface RadarVote {
  country: string
  people: number
}

const cache = new TtlCache<RadarVote[]>(5 * 60_000, 1)

/** How many people asked for each country's radar. Counts only, never who asked. Cached 5 minutes. */
export async function radarVotes(rpc: Rpc | undefined = backendRpc()): Promise<RadarVote[]> {
  if (!rpc) return []
  return cache.get('all', async () => {
    const { data, error } = await rpc('radar_votes', {})
    if (error || !Array.isArray(data)) throw new Error(`radar_votes failed: ${JSON.stringify(error).slice(0, 200)}`)
    return data.flatMap((row: unknown) => {
      const { country, people } = (row ?? {}) as Record<string, unknown>
      return typeof country === 'string' && /^[A-Z]{2}$/.test(country) && typeof people === 'number' ? [{ country, people }] : []
    })
  })
}

export const clearRadarVotes = () => cache.clear()
