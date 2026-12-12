import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Locale } from '../../server/engine/types.ts'
import {
  finishSignUp, PASSWORD_RULES, resetWithCode, sendCode, signIn, startSignUp, strongPassword, verifyCode,
  type AuthError, type PasswordRule,
} from '../lib/account.ts'
import type { Strings } from '../lib/i18n.ts'
import { takeReturn } from '../lib/return.ts'
import { Icon } from '../ui.tsx'

type View = 'in' | 'up-email' | 'up-code' | 'up-password' | 'forgot-email' | 'forgot-code' | 'verify-code'
type Tab = 'in' | 'up'

/** A sign-up in progress survives a reload, so the person can go get the code and come back. */
const SIGN_UP_KEY = 'scamradar.signup'
const RESEND_SECONDS = 60
interface SavedSignUp { view: View; email: string; placeholder: string }

function savedSignUp(): SavedSignUp | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SIGN_UP_KEY) ?? 'null') as SavedSignUp | null
    return saved && (saved.view === 'up-code' || saved.view === 'up-password') && saved.email && saved.placeholder ? saved : null
  } catch {
    return null
  }
}

function PasswordField({ id, label, value, onChange, autoComplete, t, describedBy }: {
  id: string; label: string; value: string; onChange: (value: string) => void; autoComplete: string; t: Strings; describedBy?: string
}) {
  const [shown, setShown] = useState(false)
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input
          id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} required maxLength={128}
          autoCapitalize="none" spellCheck={false} aria-describedby={describedBy} value={value} onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" className="reveal" aria-label={shown ? t.account.hide : t.account.show} aria-pressed={shown} onClick={() => setShown(!shown)}>
          <Icon name={shown ? 'eyeOff' : 'eye'} size={20} />
        </button>
      </div>
    </>
  )
}

/** The rules, each with a check mark once the password meets it. */
function Rules({ t, password, id }: { t: Strings; password: string; id: string }) {
  return (
    <ul id={id} className="rules" aria-live="polite">
      {(Object.keys(PASSWORD_RULES) as PasswordRule[]).map((rule) => {
        const met = PASSWORD_RULES[rule](password)
        return <li key={rule} className={met ? 'ok' : ''}><Icon name={met ? 'check' : 'close'} size={14} />{t.account.rules[rule]}</li>
      })}
    </ul>
  )
}

function CodeField({ t, value, onChange }: { t: Strings; value: string; onChange: (value: string) => void }) {
  return (
    <>
      <label htmlFor="code">{t.account.code}</label>
      <input
        id="code" className="code-input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required
        value={value} onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
      />
    </>
  )
}

/**
 * Sign in, or create an account in three steps: email, the emailed code, then a password.
 * "Forgot your password?" works the same way: email, then the code with the new password.
 */
export function SignInForm({ t, locale, onSignedIn, startWith = 'in' }: { t: Strings; locale: Locale; onSignedIn: () => Promise<void>; startWith?: Tab }) {
  const a = t.account
  const [view, setView] = useState<View>(() => savedSignUp()?.view ?? (startWith === 'up' ? 'up-email' : 'in'))
  const [email, setEmail] = useState(() => savedSignUp()?.email ?? '')
  const [placeholder, setPlaceholder] = useState(() => savedSignUp()?.placeholder ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<AuthError | 'mismatch' | null>(null)
  const [info, setInfo] = useState('')
  const [wait, setWait] = useState(0)
  const rulesId = useId()
  const tabs = useRef<Record<Tab, HTMLButtonElement | null>>({ in: null, up: null })

  useEffect(() => {
    if (view === 'up-code' || view === 'up-password') sessionStorage.setItem(SIGN_UP_KEY, JSON.stringify({ view, email, placeholder }))
    else sessionStorage.removeItem(SIGN_UP_KEY)
  }, [view, email, placeholder])
  useEffect(() => {
    if (wait <= 0) return
    const timer = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(timer)
  }, [wait])

  const tab: Tab | null = view === 'in' ? 'in' : view.startsWith('up-') ? 'up' : null
  const go = (next: View) => {
    setView(next)
    setError(null)
    setInfo('')
    setCode('')
  }
  const openTab = (next: Tab) => {
    go(next === 'in' ? 'in' : 'up-email')
    setPassword('')
    setConfirm('')
  }
  const onTabKey = (event: KeyboardEvent) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
    event.preventDefault()
    const next: Tab = tab === 'in' ? 'up' : 'in'
    openTab(next)
    tabs.current[next]?.focus()
  }

  /** Runs one step: shows its error, or moves on. */
  const step = (action: () => Promise<AuthError | 'mismatch' | null | void>) => async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    setInfo('')
    try {
      const failure = await action()
      if (failure) setError(failure)
    } finally {
      setBusy(false)
    }
  }

  const signInStep = step(async () => {
    const failure = await signIn(email, password, locale)
    if (failure === 'not_verified') {
      const sent = await sendCode(email, 'email-verification', locale)
      if (sent) return sent
      go('verify-code')
      setWait(RESEND_SECONDS)
      return 'not_verified'
    }
    if (failure) return failure
    await onSignedIn()
  })
  const verifyStep = step(async () => {
    const failure = (await verifyCode(email, code, locale)) ?? (await signIn(email, password, locale))
    if (failure) return failure
    await onSignedIn()
  })
  const emailStep = step(async () => {
    const answer = await startSignUp(email, locale)
    if (typeof answer === 'string') return answer
    setPlaceholder(answer.placeholder)
    go('up-code')
    setWait(RESEND_SECONDS)
  })
  const codeStep = step(async () => {
    const failure = await verifyCode(email, code, locale)
    if (failure) return failure
    go('up-password')
  })
  const passwordStep = step(async () => {
    if (!strongPassword(password)) return 'weak_password'
    if (password !== confirm) return 'mismatch'
    const failure = await finishSignUp(email, placeholder, password, locale)
    if (failure) return failure
    sessionStorage.removeItem(SIGN_UP_KEY)
    await onSignedIn()
  })
  const forgotStep = step(async () => {
    const failure = await sendCode(email, 'forget-password', locale)
    if (failure) return failure
    go('forgot-code')
    setPassword('')
    setConfirm('')
    setWait(RESEND_SECONDS)
  })
  const resetStep = step(async () => {
    if (!strongPassword(password)) return 'weak_password'
    if (password !== confirm) return 'mismatch'
    const failure = await resetWithCode(email, code, password, locale)
    if (failure) return failure
    takeReturn()
    await onSignedIn()
    // A new password ends at the home screen, wherever it was asked for.
    location.assign('#/')
  })
  const resend = async () => {
    setError(null)
    const failure = await sendCode(email, view === 'forgot-code' ? 'forget-password' : 'email-verification', locale)
    if (failure) return setError(failure)
    setInfo(a.resent)
    setWait(RESEND_SECONDS)
  }

  const message = (error && <p className="field-error" role="alert">{error === 'mismatch' ? a.mismatch : a.errors[error]}</p>) || (info && <p className="small" role="status">{info}</p>)
  const codeHelp = (
    <>
      <p className="small">{a.codeSent(email.trim().toLowerCase())}</p>
      <div className="code-actions">
        <button type="button" className="text-link" disabled={wait > 0} onClick={() => void resend()}>{wait > 0 ? a.resendIn(wait) : a.resend}</button>
        <button type="button" className="text-link" onClick={() => go(view === 'forgot-code' ? 'forgot-email' : view === 'verify-code' ? 'in' : 'up-email')}>{a.changeEmail}</button>
      </div>
    </>
  )
  const emailField = (
    <>
      <label htmlFor="email">{a.email}</label>
      <input id="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required value={email} onChange={(event) => setEmail(event.target.value)} />
    </>
  )
  const newPasswordFields = (
    <>
      <PasswordField id="new-password" label={view === 'forgot-code' ? a.newPassword : a.password} value={password} onChange={setPassword} autoComplete="new-password" t={t} describedBy={rulesId} />
      <Rules t={t} password={password} id={rulesId} />
      <PasswordField id="confirm-password" label={a.confirmPassword} value={confirm} onChange={setConfirm} autoComplete="new-password" t={t} />
    </>
  )

  return (
    <div className="card stack ask sign-in">
      {tab ? (
        <div className="tabs" role="tablist" aria-label={a.tabsLabel} onKeyDown={onTabKey}>
          {(['in', 'up'] as Tab[]).map((id) => (
            <button
              key={id} ref={(element) => { tabs.current[id] = element }} type="button" role="tab" className="tab"
              aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => openTab(id)}
            >{id === 'in' ? a.signIn : a.signUp}</button>
          ))}
        </div>
      ) : (
        <button type="button" className="text-link back-link" onClick={() => { go('in'); setPassword(''); setConfirm('') }}><Icon name="back" size={16} />{a.backToSignIn}</button>
      )}

      {view === 'in' && (
        <form className="stack" onSubmit={(event) => void signInStep(event)}>
          {emailField}
          <PasswordField id="password" label={a.password} value={password} onChange={setPassword} autoComplete="current-password" t={t} />
          <button type="button" className="text-link forgot" onClick={() => go('forgot-email')}>{a.forgot}</button>
          {message}
          <button className="button primary" disabled={busy}>{a.signIn}</button>
        </form>
      )}

      {view === 'verify-code' && (
        <form className="stack" onSubmit={(event) => void verifyStep(event)}>
          <h2>{a.verifyTitle}</h2>
          {codeHelp}
          <CodeField t={t} value={code} onChange={setCode} />
          {message}
          <button className="button primary" disabled={busy || code.length !== 6}>{a.verify}</button>
        </form>
      )}

      {tab === 'up' && (
        <>
          <p className="small step-count">{a.step(view === 'up-email' ? 1 : view === 'up-code' ? 2 : 3)}</p>
          <h2>{a.upTitles[view === 'up-email' ? 0 : view === 'up-code' ? 1 : 2]}</h2>
        </>
      )}
      {view === 'up-email' && (
        <form className="stack" onSubmit={(event) => void emailStep(event)}>
          {emailField}
          {message}
          <button className="button primary" disabled={busy}>{a.sendCode}</button>
        </form>
      )}
      {view === 'up-code' && (
        <form className="stack" onSubmit={(event) => void codeStep(event)}>
          {codeHelp}
          <CodeField t={t} value={code} onChange={setCode} />
          {message}
          <button className="button primary" disabled={busy || code.length !== 6}>{a.verify}</button>
        </form>
      )}
      {view === 'up-password' && (
        <form className="stack" onSubmit={(event) => void passwordStep(event)}>
          {newPasswordFields}
          {message}
          {error === 'restart' && <button type="button" className="text-link" onClick={() => go('forgot-email')}>{a.forgot}</button>}
          <button className="button primary" disabled={busy}>{a.finish}</button>
        </form>
      )}

      {view === 'forgot-email' && (
        <form className="stack" onSubmit={(event) => void forgotStep(event)}>
          <h2>{a.forgotTitle}</h2>
          <p className="small">{a.forgotLead}</p>
          {emailField}
          {message}
          <button className="button primary" disabled={busy}>{a.sendCode}</button>
        </form>
      )}
      {view === 'forgot-code' && (
        <form className="stack" onSubmit={(event) => void resetStep(event)}>
          <h2>{a.forgotTitle}</h2>
          {codeHelp}
          <CodeField t={t} value={code} onChange={setCode} />
          {newPasswordFields}
          {message}
          <button className="button primary" disabled={busy || code.length !== 6}>{a.savePassword}</button>
        </form>
      )}
    </div>
  )
}
