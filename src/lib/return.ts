const RETURN_KEY = 'scamradar.return'

/** Remembers the screen to come back to after signing in on the account screen. */
export function returnAfterSignIn(hash: string) {
  sessionStorage.setItem(RETURN_KEY, hash)
}

/** The screen to come back to, used once. */
export function takeReturn(): string | null {
  const hash = sessionStorage.getItem(RETURN_KEY)
  sessionStorage.removeItem(RETURN_KEY)
  return hash && /^#\/[a-z]*$/.test(hash) ? hash : null
}
