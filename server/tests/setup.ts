import { vi } from 'vitest'

// No test reaches real DNS: every domain has name servers unless a test says otherwise.
vi.mock('node:dns/promises', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:dns/promises')>()),
  resolveNs: vi.fn(async () => ['ns1.test']),
  resolveTxt: vi.fn(async () => []),
}))
