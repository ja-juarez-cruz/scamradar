import { createClient } from '@aws-amplifygen3/backend-client-js'
import { fromNodeProviderChain } from '@aws-sdk/credential-providers'

export type Rpc = (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }>

let rpc: Rpc | undefined

/** service_role, signed with the server's AWS role: no key exists to leak. Undefined without a backend. */
export function backendRpc(): Rpc | undefined {
  const url = process.env.AMPLIFY_BACKEND_URL
  if (!url) return undefined
  if (!rpc) {
    const client = createClient(url, { awsCredentialsProvider: fromNodeProviderChain() })
    // How long each call takes, without its arguments: evidence when a check times out.
    rpc = async (name, args) => {
      const started = Date.now()
      const answer = await client.rpc(name, args)
      console.log(JSON.stringify({ event: 'db_call', fn: name, ms: Date.now() - started, ok: !answer.error }))
      return answer
    }
  }
  return rpc
}
