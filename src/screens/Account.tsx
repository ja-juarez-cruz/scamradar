import { useEffect, useState } from 'react'
import type { Locale } from '../../server/engine/types.ts'
import { clearHistory, deleteCheck, history, signOut, type SavedCheck } from '../lib/account.ts'
import type { Strings } from '../lib/i18n.ts'
import { Row } from '../ui.tsx'
import type { Account as AccountState } from '../useAccount.ts'
import { takeReturn } from '../lib/return.ts'
import { SignInForm } from './SignIn.tsx'

interface Props {
  t: Strings
  locale: Locale
  account: AccountState
  onCheck: (input: string) => void
}

export function Account({ t, locale, account, onCheck }: Props) {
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
        <SignedIn t={t} locale={locale} email={account.user.email ?? ''} onCheck={onCheck} onSignOut={async () => {
          await signOut()
          await account.refresh()
        }} />
      ) : (
        <SignInForm t={t} locale={locale} onSignedIn={async () => {
          await account.refresh()
          // Sent here from another screen (a result's "sign in to keep your history"): go back to it.
          const back = takeReturn()
          if (back) location.assign(back)
        }} />
      )}
      <div className="card rows">
        {a.privacy.map(([title, detail]) => <Row key={title} title={title}><p>{detail}</p></Row>)}
      </div>
    </main>
  )
}

function SignedIn({ t, locale, email, onCheck, onSignOut }: { t: Strings; locale: Locale; email: string; onCheck: (input: string) => void; onSignOut: () => Promise<void> }) {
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
