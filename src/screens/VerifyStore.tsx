import { useEffect, useState, type FormEvent } from 'react'
import type { PackInfo } from '../../server/engine/types.ts'
import { checkStore, claimStore, deleteStoreClaim, storeClaims, type StoreCheck, type StoreClaim } from '../lib/account.ts'
import type { Strings } from '../lib/i18n.ts'
import { domainOf } from '../lib/sites.ts'
import { Icon, Row } from '../ui.tsx'
import type { Account } from '../useAccount.ts'
import { SignInForm } from './Account.tsx'

/** A store owner gets a code, publishes it, and checks it from here; the maintainer approves it afterwards. */
export function VerifyStore({ t, locale, account, packs }: { t: Strings; locale: 'es' | 'en'; account: Account; packs: PackInfo[] }) {
  const s = t.store
  return (
    <main>
      <div>
        <h1 tabIndex={-1}>{s.title}</h1>
        <p className="lead">{s.lead}</p>
      </div>
      {!account.available ? (
        <p className="note">{t.account.unavailable}</p>
      ) : account.user === undefined ? (
        <p className="small" role="status">{t.account.checking}</p>
      ) : account.user ? (
        <Claims t={t} locale={locale} packs={packs} />
      ) : (
        <>
          <section className="hint" aria-labelledby="why-store-account">
            <h2 id="why-store-account">{s.signedOutTitle}</h2>
            <p>{s.signedOutWhy}</p>
          </section>
          <SignInForm t={t} locale={locale} onSignedIn={account.refresh} startWith="up" returnTo="#/store" />
        </>
      )}
      <div className="card rows">
        {s.steps.map(([title, detail], index) => (
          <Row key={title} title={title} lead={<span className="number solid">{index + 1}</span>}><p>{detail}</p></Row>
        ))}
        <Row title={s.keepTitle}><p>{s.keepDetail}</p></Row>
      </div>
    </main>
  )
}

function Claims({ t, locale, packs }: { t: Strings; locale: 'es' | 'en'; packs: PackInfo[] }) {
  const [claims, setClaims] = useState<StoreClaim[] | null>(null)
  const [failed, setFailed] = useState(false)
  const reload = () => storeClaims().then(setClaims, () => setFailed(true))
  useEffect(() => {
    void reload()
  }, [])
  return (
    <>
      {failed && <p className="field-error" role="alert">{t.store.loadFailed}</p>}
      {claims && claims.length > 0 && (
        <section className="stack" aria-labelledby="my-claims">
          <h2 id="my-claims" className="label">{t.store.mine}</h2>
          {claims.map((claim) => (
            <Claim key={claim.id} t={t} claim={claim} onChange={reload} />
          ))}
        </section>
      )}
      <NewClaim t={t} locale={locale} packs={packs} open={claims === null ? failed : claims.length === 0} onClaimed={reload} />
    </>
  )
}

function NewClaim({ t, locale, packs, open, onClaimed }: { t: Strings; locale: 'es' | 'en'; packs: PackInfo[]; open: boolean; onClaimed: () => Promise<void> }) {
  const s = t.store
  const names = new Intl.DisplayNames([locale], { type: 'region' })
  const countries = packs.filter(({ always }) => !always).map(({ id }) => id.toUpperCase())
  const [country, setCountry] = useState(countries[0] ?? '')
  const [domain, setDomain] = useState('')
  const [name, setName] = useState('')
  const [contact, setContact] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const clean = domainOf(domain)
    if (!clean) return setError(s.badDomain)
    if (!country || !name.trim() || contact.trim().length < 3) return setError(s.failed)
    setBusy(true)
    setError('')
    try {
      const answer = await claimStore({ country, domain: clean, name, contact })
      if (answer === 'already') return setError(s.already)
      if (answer === 'limit') return setError(s.limit)
      setDomain('')
      setName('')
      setContact('')
      await onClaimed()
    } catch {
      setError(s.failed)
    } finally {
      setBusy(false)
    }
  }

  const form = (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      {countries.length > 1 && (
        <>
          <label htmlFor="store-country">{s.country}</label>
          <select id="store-country" value={country} onChange={(event) => setCountry(event.target.value)}>
            {countries.map((code) => <option key={code} value={code}>{names.of(code) ?? code}</option>)}
          </select>
        </>
      )}
      <label htmlFor="store-domain">{s.domain}</label>
      <input id="store-domain" inputMode="url" autoCapitalize="none" spellCheck={false} placeholder={s.domainHint} maxLength={300} value={domain} onChange={(event) => setDomain(event.target.value)} />
      <label htmlFor="store-name">{s.name}</label>
      <input id="store-name" maxLength={80} value={name} onChange={(event) => setName(event.target.value)} />
      <label htmlFor="store-contact">{s.contact}</label>
      <input id="store-contact" maxLength={120} aria-describedby="store-contact-hint" value={contact} onChange={(event) => setContact(event.target.value)} />
      <p id="store-contact-hint" className="small">{s.contactHint}</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button primary" disabled={busy}>{busy ? s.sending : s.submit}</button>
    </form>
  )
  return open ? (
    <section className="card stack ask" aria-labelledby="new-claim"><h2 id="new-claim" className="label">{s.newTitle}</h2>{form}</section>
  ) : (
    <details className="card ask new-claim"><summary className="label"><Icon name="plus" size={18} />{s.newTitle}</summary>{form}</details>
  )
}

function Claim({ t, claim, onChange }: { t: Strings; claim: StoreClaim; onChange: () => Promise<void> }) {
  const s = t.store
  const [result, setResult] = useState<StoreCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [copied, setCopied] = useState(false)

  const check = async () => {
    setBusy(true)
    setMessage('')
    try {
      const answer = await checkStore(claim.id)
      if (answer === 'wait') return setMessage(s.wait)
      setResult(answer)
      if (answer.status !== claim.status) await onChange()
    } catch {
      setMessage(s.checkFailed)
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    await navigator.clipboard?.writeText(claim.code).then(() => setCopied(true), () => undefined)
  }
  const remove = async () => {
    try {
      await deleteStoreClaim(claim.id)
      await onChange()
    } catch {
      setMessage(s.checkFailed)
    }
  }

  return (
    <article className="card stack claim">
      <div className="claim-head">
        <div>
          <strong className="target-text">{claim.domain}</strong>
          <span className="small">{claim.name}</span>
        </div>
        <span className={`badge ${claim.status}`}>{s.status[claim.status]}</span>
      </div>

      {claim.status === 'waiting' && (
        <>
          <div className="stack">
            <span className="small">{s.yourCode}</span>
            <div className="code-box">
              <code>{claim.code}</code>
              <button type="button" className="text-link" onClick={() => void copy()}>{copied ? s.copied : s.copy}</button>
            </div>
          </div>
          <div className="stack">
            <h3>{s.fileTitle}</h3>
            <p className="small">{s.fileHow(claim.domain)}</p>
            <h3>{s.dnsTitle}</h3>
            <p className="small">{s.dnsHow(claim.domain)}</p>
          </div>
          {result && (
            <ul className="probe" aria-live="polite">
              <li className={result.proof ? 'ok' : 'no'}><Icon name={result.proof ? 'check' : 'close'} size={16} />{result.proof ? s.proofOk(result.proof) : s.proofNo}</li>
              <li className={result.https ? 'ok' : 'no'}><Icon name={result.https ? 'check' : 'close'} size={16} />{result.https ? s.httpsOk : s.httpsNo}</li>
              <li className={result.listed ? 'no' : 'ok'}><Icon name={result.listed ? 'close' : 'check'} size={16} />{result.listed ? s.listedYes : s.listedNo}</li>
            </ul>
          )}
          <button type="button" className="button primary" disabled={busy} onClick={() => void check()}>{busy ? s.checking : s.check}</button>
        </>
      )}
      {claim.status === 'proved' && <p className="small">{s.proved}</p>}
      {claim.status === 'verified' && <p className="small">{s.verified}</p>}
      {claim.status === 'rejected' && <p className="small">{s.rejected}{claim.note ? ` ${claim.note}` : ''}</p>}
      {message && <p className="field-error" role="alert">{message}</p>}
      <button type="button" className="text-button" onClick={() => void remove()}>{s.remove}</button>
    </article>
  )
}
