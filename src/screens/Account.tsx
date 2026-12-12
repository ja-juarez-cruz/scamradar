import { useEffect, useState, type FormEvent } from 'react'
import type { Locale } from '../../server/engine/types.ts'
import { clearHistory, deleteCheck, history, signIn, signOut, signUp, type AuthError, type SavedCheck } from '../lib/account.ts'
import type { Strings } from '../lib/i18n.ts'
import { Row } from '../ui.tsx'
import type { Account as AccountState } from '../useAccount.ts'

interface Props {
  t: Strings
  locale: Locale
  account: AccountState
  hasResult: boolean
  onCheck: (input: string) => void
}

export function Account({ t, locale, account, hasResult, onCheck }: Props) {
  const a = t.account
  return (
    <main>
      <div>
        <h1 tabIndex={-1}>{a.title}</h1>
        <p className="lead">{a.lead}</p>
      </div>
      {!account.available ? (
        <p className="note">{a.unavailable}</p>
      ) : account.user === undefined ? (
        <p className="small" role="status">{a.checking}</p>
      ) : account.user ? (
        <SignedIn t={t} locale={locale} email={account.user.email ?? ''} hasResult={hasResult} onCheck={onCheck} onSignOut={async () => {
          await signOut()
          await account.refresh()
        }} />
      ) : (
        <SignInForm t={t} locale={locale} onSignedIn={account.refresh} />
      )}
      <div className="card rows">
        {a.privacy.map(([title, detail]) => <Row key={title} title={title}><p>{detail}</p></Row>)}
      </div>
    </main>
  )
}

interface FormProps {
  t: Strings
  locale: Locale
  onSignedIn: () => Promise<void>
  startWith?: 'in' | 'up'
  /** Where the verification email brings the person back. */
  returnTo?: string
}

export function SignInForm({ t, locale, onSignedIn, startWith = 'in', returnTo }: FormProps) {
  const a = t.account
  const [mode, setMode] = useState<'in' | 'up'>(startWith)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AuthError | null>(null)
  const [sent, setSent] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const failure = mode === 'in' ? await signIn(email, password, locale) : await signUp(email, password, locale, returnTo)
    setBusy(false)
    if (failure) return setError(failure)
    if (mode === 'up') {
      setSent(email)
      setMode('in')
      setPassword('')
      return
    }
    await onSignedIn()
  }

  return (
    <form className="card stack ask" onSubmit={submit}>
      <h2>{mode === 'in' ? a.signIn : a.signUp}</h2>
      {sent && <p className="note" role="status">{a.sent(sent)}</p>}
      <label htmlFor="email">{a.email}</label>
      <input id="email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
      <label htmlFor="password">{a.password}</label>
      <input
        id="password" type="password" required minLength={8} aria-describedby="password-hint"
        autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
        value={password} onChange={(event) => setPassword(event.target.value)}
      />
      <p id="password-hint" className="small">{a.passwordHint}</p>
      {error && <p className="field-error" role="alert">{a.errors[error]}</p>}
      <button className="button primary" disabled={busy}>{mode === 'in' ? a.signIn : a.signUp}</button>
      <button type="button" className="button" onClick={() => {
        setMode(mode === 'in' ? 'up' : 'in')
        setError(null)
      }}>{mode === 'in' ? a.newHere : a.haveAccount}</button>
    </form>
  )
}

function SignedIn({ t, locale, email, hasResult, onCheck, onSignOut }: { t: Strings; locale: Locale; email: string; hasResult: boolean; onCheck: (input: string) => void; onSignOut: () => Promise<void> }) {
  const a = t.account
  const [items, setItems] = useState<SavedCheck[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    history().then(setItems, () => setFailed(true))
  }, [])
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' })
  const kind = ({ input_type }: SavedCheck) => (input_type === 'phone' ? a.phone : input_type === 'image' ? a.image : input_type === 'url' ? '' : a.message)
  const label = (item: SavedCheck) => item.subject ?? kind(item)

  const remove = async (target: SavedCheck) => {
    try {
      await deleteCheck(target)
      setItems((current) => current?.filter((item) => item.id !== target.id) ?? null)
    } catch {
      setFailed(true)
    }
  }
  const clear = async () => {
    try {
      await clearHistory()
      setItems([])
    } catch {
      setFailed(true)
    }
  }

  return (
    <>
      <section className="card stack">
        <p>{a.signedInAs(email)}</p>
        {hasResult && <a className="button primary" href="#/result">{a.backToResult}</a>}
        <button className="button" onClick={() => void onSignOut()}>{a.signOut}</button>
      </section>
      <section className="stack">
        <h2>{a.history}</h2>
        <p className="small">{a.historyHint}</p>
        {failed && <p className="field-error" role="alert">{a.loadFailed}</p>}
        {items === null ? (
          !failed && <p className="small" role="status">{a.checking}</p>
        ) : items.length === 0 ? (
          <p className="small">{a.empty}</p>
        ) : (
          <>
            <ul className="card history">
              {items.map((item) => (
                <li key={item.id}>
                  <span className={`dot ${item.level}`} aria-hidden="true" />
                  <div>
                    {item.subject ? (
                      <button className="history-open target-text" onClick={() => onCheck(item.subject!)} aria-label={a.checkAgain(item.subject)}>{item.subject}</button>
                    ) : (
                      <strong className="target-text">{label(item)}</strong>
                    )}
                    <span className="small">{item.subject && kind(item) ? `${kind(item)} · ` : ''}{t.levels[item.level]}{item.level === 'inconclusive' ? '' : ` · ${item.score}`} · {date.format(new Date(item.created_at))}</span>
                  </div>
                  <button className="text-button" onClick={() => void remove(item)} aria-label={`${a.remove}: ${label(item)}`}>{a.remove}</button>
                </li>
              ))}
            </ul>
            <button className="button" onClick={() => void clear()}>{a.clear}</button>
          </>
        )}
      </section>
    </>
  )
}
