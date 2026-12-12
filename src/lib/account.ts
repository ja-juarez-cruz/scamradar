import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { CheckResult, InputType, Level, Locale } from '../../server/engine/types.ts'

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

export type AuthError = 'wrong_password' | 'not_verified' | 'too_short' | 'offline' | 'too_many' | 'failed'

function authError(error: { code?: string; status?: number } | null): AuthError | null {
  if (!error) return null
  if (error.status === 0) return 'offline'
  if (error.status === 429) return 'too_many'
  if (error.code === 'INVALID_EMAIL_OR_PASSWORD') return 'wrong_password'
  if (error.code === 'EMAIL_NOT_VERIFIED') return 'not_verified'
  if (error.code === 'PASSWORD_TOO_SHORT') return 'too_short'
  return 'failed'
}

export async function currentUser(locale: Locale): Promise<User | null> {
  if (!accountsAvailable) return null
  const { data } = await backend(locale).auth.getSession()
  const user = data?.session?.user
  return user ? { id: user.id, email: user.email ?? undefined } : null
}

export async function signIn(email: string, password: string, locale: Locale): Promise<AuthError | null> {
  const { error } = await backend(locale).auth.signIn.email({ email, password })
  return authError(error)
}

/** With email verification on, no session comes back: the person confirms by email first. */
export async function signUp(email: string, password: string, locale: Locale, returnTo = '#/account'): Promise<AuthError | null> {
  const { error } = await backend(locale).auth.signUp.email({ email, password, name: email.split('@')[0], callbackURL: `${location.origin}/${returnTo}` })
  return authError(error)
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

export async function history(): Promise<SavedCheck[]> {
  const { data, error } = await backend().from('checks').select('id, input_type, subject, level, score, created_at').order('created_at', { ascending: false }).limit(50)
  fail('history', error)
  return (data ?? []) as SavedCheck[]
}

/**
 * Whether this same result is already in the history: the latest entry for the link has
 * the same level and score. A different result of the same link is worth keeping.
 */
export async function isSaved(result: CheckResult): Promise<boolean> {
  if (!result.link) return false
  const { data, error } = await backend().from('checks').select('level, score').eq('subject', result.link).order('created_at', { ascending: false }).limit(1)
  fail('saved', error)
  const latest = (data ?? [])[0] as { level: string; score: number } | undefined
  return latest !== undefined && latest.level === result.level && latest.score === result.score
}

/** Keeps the link that was checked. Of a message or a screenshot, never its text. */
export async function saveCheck(result: CheckResult): Promise<void> {
  const subject = result.link
  const { error } = await backend().from('checks').insert({ input_type: result.inputType, subject, level: result.level, score: result.score, packs: result.packs })
  fail('save', error)
}

export async function deleteCheck(id: number): Promise<void> {
  const { error } = await backend().from('checks').delete().eq('id', id)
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

export interface Site {
  name: string
  url: string
}

export interface RadarProposal {
  country: string
  brands: Site[]
  reportTo: Site[]
  scams: string
}

/** "falabella.com.co" becomes "https://falabella.com.co"; anything that is not https stays invalid. */
export function siteUrl(written: string): string | null {
  const trimmed = written.trim()
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  if (!URL.canParse(withScheme)) return null
  const url = new URL(withScheme)
  return url.protocol === 'https:' && url.hostname.includes('.') && !url.username && withScheme.length <= 300 ? url.href : null
}

/** One proposal per person and country: a second one for the same country is already counted. */
export async function proposeRadar(proposal: RadarProposal): Promise<'proposed' | 'already' | 'limit'> {
  const { error } = await backend().from('radar_proposals').insert({
    country: proposal.country,
    brands: proposal.brands,
    report_to: proposal.reportTo,
    scams: proposal.scams.trim() || null,
  })
  if (!error) return 'proposed'
  if (error.code === 'WRITE_CONFLICT') return 'already'
  if (`${error.message}`.includes('proposal_limit')) return 'limit'
  fail('proposeRadar', error)
  return 'proposed'
}
