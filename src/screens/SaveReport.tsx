import { useEffect, useState } from 'react'
import type { CheckResult } from '../../server/engine/types.ts'
import { hasReported, report, saveCheck, withdrawReport } from '../lib/account.ts'
import type { Strings } from '../lib/i18n.ts'
import type { Account } from '../useAccount.ts'

/** Nothing is stored until the person taps one of these. Give it a key per result, so it starts over. */
export function SaveReport({ t, account, result }: { t: Strings; account: Account; result: CheckResult }) {
  const s = t.save
  const [saved, setSaved] = useState(false)
  const [reported, setReported] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const domain = result.reportable
  const signedIn = Boolean(account.user)

  useEffect(() => {
    if (signedIn && domain) hasReported(domain).then(setReported, () => setReported(false))
  }, [signedIn, domain])

  if (!account.available) return null
  if (!signedIn) {
    return account.user === null ? <a className="button" href="#/account">{s.signInFirst}</a> : null
  }

  const act = async (action: () => Promise<void>) => {
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch {
      setMessage(s.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card stack">
      <h2>{s.title}</h2>
      <button className="button" disabled={busy || saved} onClick={() => void act(async () => {
        await saveCheck(result)
        setSaved(true)
      })}>{saved ? s.saved : s.save}</button>
      {domain && (
        reported ? (
          <>
            <p className="small">{s.reported}</p>
            <button className="text-button" disabled={busy} onClick={() => void act(async () => {
              await withdrawReport(domain)
              setReported(false)
            })}>{s.withdraw}</button>
          </>
        ) : (
          <>
            <p className="small">{s.reportHint(domain)}</p>
            <button className="button" disabled={busy || reported === null} onClick={() => void act(async () => {
              if ((await report(domain)) === 'limit') return setMessage(s.limit)
              setReported(true)
            })}>{s.report}</button>
          </>
        )
      )}
      {message && <p className="field-error" role="alert">{message}</p>}
    </section>
  )
}
