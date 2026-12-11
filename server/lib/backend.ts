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
    rpc = (name, args) => client.rpc(name, args)
  }
  return rpc
}
