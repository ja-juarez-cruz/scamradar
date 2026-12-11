import { backendRpc } from './backend.ts'

/** Analyses per UTC day across every server, to cap what Bedrock can cost. */
export const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT ?? 500)

export type QuotaAnswer = 'allowed' | 'exhausted' | 'unavailable'

/**
 * Spends one analysis of today's quota. It happens only when the AI is about to run. Without a database, the AI does not run.
 */
export async function takeAiCall(rpc = backendRpc(), limit = AI_DAILY_LIMIT): Promise<QuotaAnswer> {
  if (!rpc) return 'unavailable'
  try {
    const { data, error } = await rpc('take_ai_call', { daily_limit: limit })
    if (error) throw new Error(JSON.stringify(error))
    return data === true ? 'allowed' : 'exhausted'
  } catch (error) {
    console.error(JSON.stringify({ event: 'ai_quota_failed', error: error instanceof Error ? error.message.slice(0, 300) : 'unknown' }))
    return 'unavailable'
  }
}
