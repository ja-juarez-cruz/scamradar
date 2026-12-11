import { createClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

/** Analyses per UTC day across every server, to cap what Bedrock can cost. */
export const AI_DAILY_LIMIT = Number(process.env.AI_DAILY_LIMIT ?? 500)

export type QuotaAnswer = 'allowed' | 'exhausted' | 'unavailable'

type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>

let defaultRpc: Rpc | undefined

/** service_role, signed with the server's AWS role: no key exists to leak. */
function backendRpc(): Rpc | undefined {
  const url = process.env.AMPLIFY_BACKEND_URL
  if (!url) return undefined
  if (!defaultRpc) {
    const client = createClient(url, { awsCredentialsProvider: fromNodeProviderChain() })
    defaultRpc = (name, args) => client.rpc(name, args)
  }
  return defaultRpc
}

/**
 * Spends one analysis of today's quota. It is the only database call in a check, and it
 * happens only when the AI is about to run. Without a database, the AI does not run.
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
