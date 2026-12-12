import { useEffect, useState } from 'react'
import type { CheckResult } from '../../server/engine/types.ts'
import { hasReported, propose, recordCheck, report, withdrawReport } from '../lib/account.ts'
import type { Strings } from '../lib/i18n.ts'
import { Icon } from '../ui.tsx'
import { returnAfterSignIn } from '../lib/return.ts'
import type { Account } from '../useAccount.ts'

/** A signed-in person's check of a link goes in their history by itself; reports and proposals wait for a tap. Give it a key per result, so it starts over. */
export function SaveReport({ t, account, result, radarOf }: { t: Strings; account: Account; result: CheckResult; radarOf: (id: string) => string }) {
  const s = t.save
  /** null while it is being kept. */
  const [saved, setSaved] = useState<boolean | 'failed' | null>(null)
  const [reported, setReported] = useState<boolean | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [proposed, setProposed] = useState<string[]>([])
  // A site can be reported once it raised an alert, never from a clean result. A page or profile on a
  // social network rarely raises one, and the person reporting it usually already paid: it always can.
  const alerted = result.signals.some(({ status, risk }) => status === 'ok' && (risk ?? 0) > 0)
  const reportable = result.reportable
  const social = reportable?.kind === 'social'
  const domain = reportable && (social || alerted) ? reportable.target : null
  const signedIn = Boolean(account.user)

  useEffect(() => {
    if (signedIn && domain) hasReported(domain).then(setReported, () => setReported(false))
  }, [signedIn, domain])
  useEffect(() => {
    if (signedIn) recordCheck(result).then(setSaved, () => setSaved('failed'))
  }, [signedIn, result])

  if (!account.available) return null
  if (!signedIn) {
    return account.user === null ? <a className="button" href="#/account" onClick={() => returnAfterSignIn('#/result')}>{s.signInFirst}</a> : null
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
      {saved === true && (
        <div className="saved">
          <p className="small" role="status"><Icon name="check" size={16} /> {s.saved}</p>
          <a className="text-button" href="#/account">{s.seeHistory}</a>
        </div>
      )}
      {saved === 'failed' && <p className="small" role="status">{s.notSaved}</p>}
      {domain && (
        reported ? (
          <>
            <p className="small">{social ? s.reportedAccount : s.reported}</p>
            <button className="text-button" disabled={busy} onClick={() => void act(async () => {
              await withdrawReport(domain)
              setReported(false)
            })}>{s.withdraw}</button>
          </>
        ) : (
          <>
            <p className="small">{social ? s.reportAccountHint(domain) : s.reportHint(domain)}</p>
            <button className="button" disabled={busy || reported === null} onClick={() => void act(async () => {
              if ((await report(domain)) === 'limit') return setMessage(s.limit)
              setReported(true)
            })}>{social ? s.reportAccount : s.report}</button>
          </>
        )
      )}
      {result.proposable.map((id) => (
        proposed.includes(id) ? (
          <p key={id} className="small" role="status">{s.proposed}</p>
        ) : (
          <div key={id} className="stack">
            <p className="small">{s.proposeHint(radarOf(id))}</p>
            <button className="button" disabled={busy} onClick={() => void act(async () => {
              if ((await propose(id, result.input)) === 'limit') return setMessage(s.proposeLimit)
              setProposed((current) => [...current, id])
            })}>{s.propose(radarOf(id))}</button>
          </div>
        )
      ))}
      {message && <p className="field-error" role="alert">{message}</p>}
    </section>
  )
}
