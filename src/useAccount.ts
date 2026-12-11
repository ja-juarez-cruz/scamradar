import { useCallback, useEffect, useState } from 'react'
import type { Locale } from '../server/engine/types.ts'
import { accountsAvailable, currentUser, type User } from './lib/account.ts'

export interface Account {
  available: boolean
  /** undefined while the session is being read. */
  user: User | null | undefined
  refresh: () => Promise<void>
}

export function useAccount(locale: Locale): Account {
  const [user, setUser] = useState<User | null | undefined>(accountsAvailable ? undefined : null)
  const refresh = useCallback(async () => {
    setUser(await currentUser(locale).catch(() => null))
  }, [locale])
  useEffect(() => {
    let current = true
    currentUser(locale).then((next) => current && setUser(next), () => current && setUser(null))
    return () => {
      current = false
    }
  }, [locale])
  return { available: accountsAvailable, user, refresh }
}
