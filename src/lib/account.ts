import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { CheckResult, InputType, Level, Locale } from '../../server/engine/types.ts'
import type { Contact, Site } from './sites.ts'

const URL_ = import.meta.env.AMPLIFY_BACKEND_URL
const KEY = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY

/** Without a backend (plain `npm run dev`), checks still work and accounts are off. */
export const accountsAvailable = Boolean(URL_ && KEY)

let client: ReturnType<typeof createClient> | undefined
let clientLocale: Locale | undefined

/**
 * One client per page. Creating it on load also finishes the sign-in that the email
 * verification link starts, since that link comes back to the site's root.
 */
function backend(locale: Locale = clientLocale ?? 'es') {
  if (!client || locale !== clientLocale) {
    client = createClient(URL_, KEY, { auth: { locale } })
    clientLocale = locale
  }
  return client
}

export interface User {
  id: string
  email?: string
}

export type AuthError =
  | 'wrong_password' | 'not_verified' | 'too_short' | 'offline' | 'too_many' | 'failed' | 'alias_email'
  | 'bad_code' | 'expired_code' | 'weak_password' | 'restart'

/** name+anything@mail.com: the same inbox as name@mail.com, so it would let one person count twice. */
export const hasEmailAlias = (email: string) => /\+[^@]*@/.test(email)

/** The rules a new password must meet, each shown with a check mark as the person types. */
export const PASSWORD_RULES = {
  length: (password: string) => password.length >= 8 && password.length <= 128,
  upper: (password: string) => /[A-ZÁÉÍÓÚÑ]/.test(password),
  lower: (password: string) => /[a-záéíóúñ]/.test(password),
  number: (password: string) => /[0-9]/.test(password),
  symbol: (password: string) => /[^A-Za-z0-9ÁÉÍÓÚÑáéíóúñ\s]/.test(password),
}
export type PasswordRule = keyof typeof PASSWORD_RULES
export const strongPassword = (password: string) => Object.values(PASSWORD_RULES).every((rule) => rule(password))

function authError(error: { code?: string; status?: number } | null): AuthError | null {
  if (!error) return null
  if (error.status === 0) return 'offline'
  if (error.status === 429 || error.code === 'TOO_MANY_ATTEMPTS') return 'too_many'
  if (error.code === 'INVALID_EMAIL_OR_PASSWORD') return 'wrong_password'
  if (error.code === 'EMAIL_NOT_VERIFIED') return 'not_verified'
  if (error.code === 'PASSWORD_TOO_SHORT') return 'too_short'
  if (error.code === 'INVALID_OTP') return 'bad_code'
  if (error.code === 'OTP_EXPIRED') return 'expired_code'
  return 'failed'
}

/** Calls an auth route the SDK has no method for; its errors come back as an AuthError code. */
async function authCall(locale: Locale, path: string, body: Record<string, unknown>): Promise<AuthError | null> {
  try {
    await backend(locale).auth.$fetch(path, { method: 'POST', body })
    return null
  } catch (error) {
    return authError(error as { code?: string; status?: number })
  }
}

const clean = (email: string) => email.trim().toLowerCase()

export async function currentUser(locale: Locale): Promise<User | null> {
  if (!accountsAvailable) return null
  const { data } = await backend(locale).auth.getSession()
  const user = data?.session?.user
  return user ? { id: user.id, email: user.email ?? undefined } : null
}

export async function signIn(email: string, password: string, locale: Locale): Promise<AuthError | null> {
  const { error } = await backend(locale).auth.signIn.email({ email: clean(email), password })
  return authError(error)
}

/** A long random password the person never sees: it holds the account until they choose theirs. */
function placeholderPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(18))
  return `Sr-${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}-Aa1!`
}

/**
 * Sign-up, step 1: creates the account with a placeholder password and emails a 6-digit code.
 * The placeholder comes back so step 3 can swap it for the person's own password.
 */
export async function startSignUp(email: string, locale: Locale): Promise<{ placeholder: string } | AuthError> {
  const address = clean(email)
  if (hasEmailAlias(address)) return 'alias_email'
  const placeholder = placeholderPassword()
  const { error } = await backend(locale).auth.signUp.email({ email: address, password: placeholder, name: address.split('@')[0] })
  const failure = authError(error)
  if (failure) return failure
  return (await sendCode(address, 'email-verification', locale)) ?? { placeholder }
}

/** Emails a 6-digit code: to confirm the address, or to choose a new password. */
export function sendCode(email: string, type: 'email-verification' | 'forget-password', locale: Locale): Promise<AuthError | null> {
  return authCall(locale, '/email-otp/send-verification-otp', { email: clean(email), type })
}

/** Confirms the address with the emailed code. */
export function verifyCode(email: string, otp: string, locale: Locale): Promise<AuthError | null> {
  return authCall(locale, '/email-otp/verify-email', { email: clean(email), otp })
}

/**
 * Sign-up, step 3: signs in with the placeholder and sets the person's password. 'restart' when
 * the address already had an account from before, whose password this browser does not know.
 */
export async function finishSignUp(email: string, placeholder: string, password: string, locale: Locale): Promise<AuthError | null> {
  if (!strongPassword(password)) return 'weak_password'
  const auth = backend(locale).auth
  const signedIn = authError((await auth.signIn.email({ email: clean(email), password: placeholder })).error)
  if (signedIn === 'wrong_password') return 'restart'
  if (signedIn) return signedIn
  const changed = authError((await auth.changePassword({ currentPassword: placeholder, newPassword: password })).error)
  // A fresh session with the new password, so nothing keeps the one the placeholder opened.
  return changed ?? signIn(email, password, locale)
}

/** Sets a new password with the code from a "forgot password" email, then signs in with it. */
export async function resetWithCode(email: string, otp: string, password: string, locale: Locale): Promise<AuthError | null> {
  if (!strongPassword(password)) return 'weak_password'
  const failure = await authCall(locale, '/email-otp/reset-password', { email: clean(email), otp, password })
  return failure ?? signIn(email, password, locale)
}

/** The person's current token, renewed by the client when it expires. */
export async function accessToken(): Promise<string | null> {
  if (!accountsAvailable) return null
  const { data } = await backend().auth.getSession()
  return data?.session?.access_token ?? null
}

export async function signOut(): Promise<void> {
  await backend().auth.signOut()
}

export interface SavedCheck {
  id: number
  input_type: InputType
  subject: string | null
  level: Level
  score: number
  created_at: string
}

const fail = (what: string, error: { code?: string; message?: string } | null) => {
  if (error) throw new Error(`${what}: ${error.code ?? ''} ${error.message ?? ''}`)
}

/** The latest entry for each link, newest first. Entries saved twice before updates existed show once. */
export async function history(): Promise<SavedCheck[]> {
  const { data, error } = await backend().from('checks').select('id, input_type, subject, level, score, created_at').order('created_at', { ascending: false }).limit(100)
  fail('history', error)
  const seen = new Set<string>()
  return ((data ?? []) as SavedCheck[]).filter(({ subject }) => {
    if (!subject) return true
    if (seen.has(subject)) return false
    seen.add(subject)
    return true
  }).slice(0, 50)
}

/**
 * Keeps a finished check of a link in the person's history: the link's entry gets the new
 * result and time, or a new entry is added. A check without a link (a message or a screenshot
 * with none) is not kept, and a message's text never is. Returns whether it was kept.
 */
export async function recordCheck(result: CheckResult): Promise<boolean> {
  const subject = result.link
  if (!subject) return false
  const fields = { input_type: result.inputType, level: result.level, score: result.score, packs: result.packs }
  const { data, error } = await backend().from('checks').select('id').eq('subject', subject).order('created_at', { ascending: false }).limit(1)
  fail('find', error)
  const existing = (data ?? [])[0] as { id: number } | undefined
  const { error: saveError } = existing
    ? await backend().from('checks').update({ ...fields, created_at: new Date().toISOString() }).eq('id', existing.id)
    : await backend().from('checks').insert({ ...fields, subject })
  fail('save', saveError)
  return true
}

/** Deletes an entry; for a link, every entry of that link, so an older one does not come back. */
export async function deleteCheck(item: { id: number; subject: string | null }): Promise<void> {
  const query = backend().from('checks').delete()
  const { error } = await (item.subject ? query.eq('subject', item.subject) : query.eq('id', item.id))
  fail('delete', error)
}

export async function clearHistory(): Promise<void> {
  const { error } = await backend().from('checks').delete().gt('id', 0)
  fail('clear', error)
}

export const REPORTS_PER_DAY = 10

export async function hasReported(domain: string): Promise<boolean> {
  const { data, error } = await backend().from('reports').select('id').eq('domain', domain).limit(1)
  fail('reported', error)
  return (data ?? []).length > 0
}

export async function report(domain: string): Promise<'reported' | 'limit'> {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString()
  const { count } = await backend().from('reports').select('id', { count: 'exact', head: true }).gt('created_at', since)
  if ((count ?? 0) >= REPORTS_PER_DAY) return 'limit'
  const { error } = await backend().from('reports').insert({ domain })
  // WRITE_CONFLICT: this account already reported it, which is what the person wanted.
  if (error && error.code !== 'WRITE_CONFLICT') fail('report', error)
  return 'reported'
}

export async function withdrawReport(domain: string): Promise<void> {
  const { error } = await backend().from('reports').delete().eq('domain', domain)
  fail('withdraw', error)
}

/** The page's address without the query or fragment, which can carry personal data. */
export const suggestionUrl = (input: string) => {
  const url = new URL(input.trim())
  return `https://${url.hostname.toLowerCase()}${url.pathname}`.slice(0, 300)
}

export async function propose(packId: string, input: string): Promise<'proposed' | 'limit'> {
  const { error } = await backend().from('suggestions').insert({ pack_id: packId, url: suggestionUrl(input) })
  if (!error || error.code === 'WRITE_CONFLICT') return 'proposed'
  if (`${error.message}`.includes('suggestion_limit')) return 'limit'
  fail('propose', error)
  return 'proposed'
}

export interface RadarProposal {
  country: string
  brands: Site[]
  reportTo: Site[]
  contacts: Contact[]
  scams: string
}

/** One proposal per person and country: a second one for the same country is already counted. */
export async function proposeRadar(proposal: RadarProposal): Promise<'proposed' | 'already' | 'limit'> {
  const { error } = await backend().from('radar_proposals').insert({
    country: proposal.country,
    brands: proposal.brands,
    report_to: proposal.reportTo,
    contacts: proposal.contacts,
    scams: proposal.scams.trim().slice(0, 1000) || null,
  })
  if (!error) return 'proposed'
  if (error.code === 'WRITE_CONFLICT') return 'already'
  if (`${error.message}`.includes('proposal_limit')) return 'limit'
  fail('proposeRadar', error)
  return 'proposed'
}

export interface StoreClaim {
  id: number
  country: string
  domain: string
  name: string
  code: string
  status: 'waiting' | 'proved' | 'verified' | 'rejected'
  note: string | null
  created_at: string
}

/** What the server found when it checked a claim's site. */
export interface StoreCheck {
  status: StoreClaim['status']
  proof: 'dns' | 'file' | null
  https: boolean
  listed: boolean
}

export async function storeClaims(): Promise<StoreClaim[]> {
  const { data, error } = await backend().from('store_claims').select('id, country, domain, name, code, status, note, created_at').order('created_at', { ascending: false }).limit(20)
  fail('storeClaims', error)
  return (data ?? []) as StoreClaim[]
}

/** The database makes the claim's code; the person only gives these. */
export async function claimStore(claim: { country: string; domain: string; name: string; contact: string }): Promise<'claimed' | 'already' | 'limit'> {
  const { error } = await backend().from('store_claims').insert({ country: claim.country, domain: claim.domain, name: claim.name.trim(), contact: claim.contact.trim() })
  if (!error) return 'claimed'
  if (error.code === 'WRITE_CONFLICT') return 'already'
  if (`${error.message}`.includes('claim_limit')) return 'limit'
  fail('claimStore', error)
  return 'claimed'
}

export async function deleteStoreClaim(id: number): Promise<void> {
  const { error } = await backend().from('store_claims').delete().eq('id', id)
  fail('deleteStoreClaim', error)
}

/** Asks the server to look for the claim's code on the site. 'wait' when checked too often. */
export async function checkStore(id: number): Promise<StoreCheck | 'wait'> {
  const token = await accessToken()
  if (!token) throw new Error('signed out')
  const response = await fetch('/api/store-check', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ id }) })
  if (response.status === 429) return 'wait'
  if (!response.ok) throw new Error(`store check ${response.status}`)
  return (await response.json()) as StoreCheck
}
