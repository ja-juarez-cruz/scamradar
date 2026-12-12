import { useEffect, useState, type FormEvent } from 'react'
import type { Locale, PackInfo } from '../../server/engine/types.ts'
import { proposeRadar } from '../lib/account.ts'
import { nameFromUrl, parseProposal } from '../lib/sites.ts'
import { fetchRadarVotes, type RadarVote } from '../lib/api.ts'
import type { Strings } from '../lib/i18n.ts'
import { proposalUrl, REPO_URL, storeApplicationUrl } from '../lib/proposal.ts'
import { Icon, Row } from '../ui.tsx'
import type { Account } from '../useAccount.ts'
import { SignInForm } from './Account.tsx'

// Where scams in Spanish and English reach people first. Countries that already have a radar are left out.
const COUNTRIES = ['AR', 'BO', 'BR', 'CA', 'CL', 'CO', 'CR', 'CU', 'DE', 'DO', 'EC', 'ES', 'FR', 'GB', 'GT', 'HN', 'IT', 'MX', 'NI', 'PA', 'PE', 'PR', 'PT', 'PY', 'SV', 'US', 'UY', 'VE']

const MAX_FILE_BYTES = 50_000
// The database takes up to these many per proposal.
const MAX_BRANDS = 30
const MAX_REPORTS = 10
const MAX_SCAMS = 1000

const hostOf = (url: string) => new URL(url).hostname.replace(/^www\./, '')

/** One thing the text gave: its name can be fixed, and it can be left out or moved to the other list. */
function Found({ t, name, detail, onName, onRemove, move }: {
  t: Strings; name: string; detail: string; onName: (name: string) => void; onRemove: () => void; move?: { label: string; run: () => void }
}) {
  const f = t.radarForm
  return (
    <li>
      <input aria-label={f.nameOf(detail)} maxLength={80} value={name} onChange={(event) => onName(event.target.value)} />
      <span className="small found-host">{detail}</span>
      {move && <button type="button" className="found-move" onClick={move.run}>{move.label}</button>}
      <button type="button" className="found-remove" aria-label={f.remove(name)} onClick={onRemove}>×</button>
    </li>
  )
}

function ProposalForm({ t, locale, taken }: { t: Strings; locale: Locale; taken: string[] }) {
  const f = t.radarForm
  const names = new Intl.DisplayNames([locale], { type: 'region' })
  const countries = COUNTRIES.filter((code) => !taken.includes(code)).map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, locale))
  const [country, setCountry] = useState('')
  const [text, setText] = useState('')
  // Fixes the person makes to what the text gave, kept by site, number or note.
  const [renamed, setRenamed] = useState<Record<string, string>>({})
  const [removed, setRemoved] = useState<string[]>([])
  const [moved, setMoved] = useState<string[]>([])
  const [fileError, setFileError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null)

  const parsed = parseProposal(text)
  const keep = <T,>(items: T[], key: (item: T) => string) => items.filter((item) => !removed.includes(key(item)))
  const named = (key: string, name: string) => renamed[key] ?? name
  const brands = keep([...parsed.brands.filter(({ url }) => !moved.includes(url)), ...parsed.reportSites.filter(({ url }) => moved.includes(url))], ({ url }) => url)
  const reportSites = keep([...parsed.reportSites.filter(({ url }) => !moved.includes(url)), ...parsed.brands.filter(({ url }) => moved.includes(url))], ({ url }) => url)
  const contacts = keep(parsed.contacts, ({ value }) => value)
  const notes = keep(parsed.notes, (note) => `note:${note}`)
  const scams = [...notes, ...(parsed.flagged.length ? [f.flaggedNote(parsed.flagged.join(', '))] : [])].join('\n')
  const remove = (key: string) => setRemoved([...removed, key])
  const toggleMove = (url: string) => setMoved(moved.includes(url) ? moved.filter((other) => other !== url) : [...moved, url])

  const load = async (file: File | undefined) => {
    setFileError(false)
    if (!file) return
    if (file.size > MAX_FILE_BYTES) return setFileError(true)
    const content = await file.text()
    setText(text.trim() ? `${text.trim()}\n${content}` : content)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!country || brands.length === 0) return setMessage({ text: f.needBrand, good: false })
    if (brands.length > MAX_BRANDS) return setMessage({ text: f.tooMany(MAX_BRANDS), good: false })
    if (reportSites.length > MAX_REPORTS || contacts.length > MAX_REPORTS) return setMessage({ text: f.tooMany(MAX_REPORTS), good: false })
    setBusy(true)
    setMessage(null)
    const name = names.of(country) ?? country
    try {
      const answer = await proposeRadar({
        country,
        brands: brands.map(({ name: brand, url }) => ({ name: named(url, brand).trim() || nameFromUrl(url), url })),
        reportTo: reportSites.map(({ name: place, url }) => ({ name: named(url, place).trim() || nameFromUrl(url), url })),
        contacts: contacts.map(({ name: who, kind, value }) => ({ name: named(value, who).trim() || who, kind, value })),
        scams: scams.slice(0, MAX_SCAMS),
      })
      setMessage(answer === 'limit' ? { text: f.limit, good: false } : { text: answer === 'already' ? f.already(name) : f.done(name), good: true })
      if (answer !== 'limit') {
        setText('')
        setRenamed({})
        setRemoved([])
        setMoved([])
      }
    } catch {
      setMessage({ text: f.failed, good: false })
    } finally {
      setBusy(false)
    }
  }

  const anything = brands.length + reportSites.length + contacts.length + notes.length > 0
  return (
    <form className="card stack ask" onSubmit={submit} noValidate>
      <label htmlFor="country">{f.country}</label>
      <select id="country" required value={country} onChange={(event) => setCountry(event.target.value)}>
        <option value="" disabled>{f.chooseCountry}</option>
        {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
      </select>

      <label htmlFor="list">{f.listTitle}</label>
      <p className="small">{f.listHint}</p>
      <textarea id="list" rows={8} maxLength={50_000} placeholder={f.listPlaceholder} autoCapitalize="none" spellCheck={false} value={text} onChange={(event) => setText(event.target.value)} />
      <label className="button" htmlFor="list-file"><Icon name="upload" size={18} />{f.upload}</label>
      <input id="list-file" className="visually-hidden" type="file" accept=".txt,.csv,text/plain,text/csv" onChange={(event) => { void load(event.target.files?.[0]); event.target.value = '' }} />
      {fileError && <p className="field-error" role="alert">{f.fileTooBig}</p>}

      {anything && (
        <div className="found" aria-live="polite">
          <p className="small"><strong>{f.understood}</strong></p>
          {brands.length > 0 && (
            <>
              <h3>{f.brandsFound(brands.length, MAX_BRANDS)}</h3>
              <ul>
                {brands.map(({ name, url }) => (
                  <Found key={url} t={t} name={named(url, name)} detail={hostOf(url)} onName={(value) => setRenamed({ ...renamed, [url]: value })} onRemove={() => remove(url)} move={{ label: f.toReport, run: () => toggleMove(url) }} />
                ))}
              </ul>
            </>
          )}
          {(reportSites.length > 0 || contacts.length > 0) && (
            <>
              <h3>{f.reportFound}</h3>
              <ul>
                {reportSites.map(({ name, url }) => (
                  <Found key={url} t={t} name={named(url, name)} detail={hostOf(url)} onName={(value) => setRenamed({ ...renamed, [url]: value })} onRemove={() => remove(url)} move={{ label: f.toBrands, run: () => toggleMove(url) }} />
                ))}
                {contacts.map(({ name, value }) => (
                  <Found key={value} t={t} name={named(value, name)} detail={value} onName={(next) => setRenamed({ ...renamed, [value]: next })} onRemove={() => remove(value)} />
                ))}
              </ul>
            </>
          )}
          {notes.length > 0 && (
            <>
              <h3>{f.scamsFound}</h3>
              <ul className="found-notes">
                {notes.map((note) => (
                  <li key={note}><span>{note}</span><button type="button" className="found-remove" aria-label={f.remove(note.slice(0, 30))} onClick={() => remove(`note:${note}`)}>×</button></li>
                ))}
              </ul>
            </>
          )}
          {parsed.flagged.length > 0 && <p className="small">{f.flagged(parsed.flagged.join(', '))}</p>}
        </div>
      )}
      {(brands.length > MAX_BRANDS || reportSites.length > MAX_REPORTS || contacts.length > MAX_REPORTS) && <p className="field-error" role="alert">{f.tooMany(brands.length > MAX_BRANDS ? MAX_BRANDS : MAX_REPORTS)}</p>}
      {scams.length > MAX_SCAMS && <p className="small">{f.scamsCut(MAX_SCAMS)}</p>}
      {parsed.ignored.length > 0 && <p className="small">{f.unread(parsed.ignored.length)} <span className="unread">{parsed.ignored.slice(0, 3).join(' · ')}</span></p>}

      {message && <p className={message.good ? 'note good' : 'field-error'} role={message.good ? 'status' : 'alert'}>{message.text}</p>}
      <button className="button primary" disabled={busy}>{busy ? f.sending : f.send}</button>
    </form>
  )
}

export function AddRadar({ t, locale, account, packs }: { t: Strings; locale: Locale; account: Account; packs: PackInfo[] }) {
  const f = t.radarForm
  const [votes, setVotes] = useState<RadarVote[]>([])
  useEffect(() => {
    const controller = new AbortController()
    fetchRadarVotes(controller.signal).then(setVotes, () => undefined)
    return () => controller.abort()
  }, [])
  const names = new Intl.DisplayNames([locale], { type: 'region' })
  const taken = packs.map(({ id }) => id.toUpperCase())

  return (
    <main>
      <div>
        <h1 tabIndex={-1}>{t.addTitle}</h1>
        <p className="lead">{t.addLead}</p>
      </div>

      {votes.length > 0 && (
        <section className="stack" aria-labelledby="votes">
          <h2 id="votes" className="label">{f.votesTitle}</h2>
          <div className="card rows">
            {votes.slice(0, 5).map(({ country, people }) => (
              <div key={country} className="row waiting-row"><span className="row-title">{names.of(country) ?? country}</span><span className="small">{f.people(people)}</span></div>
            ))}
          </div>
        </section>
      )}

      {!account.available ? (
        <p className="note">{t.account.unavailable}</p>
      ) : account.user === undefined ? (
        <p className="small" role="status">{t.account.checking}</p>
      ) : account.user ? (
        <ProposalForm t={t} locale={locale} taken={taken} />
      ) : (
        <>
          <section className="hint" aria-labelledby="why-account">
            <h2 id="why-account">{f.signedOutTitle}</h2>
            <p>{f.signedOutWhy}</p>
          </section>
          <SignInForm t={t} locale={locale} onSignedIn={account.refresh} startWith="up" returnTo="#/add" />
        </>
      )}

      <div className="card rows">
        <Row title={t.reviewTitle}><p>{t.reviewDetail}</p></Row>
      </div>
      {REPO_URL && <a className="small center" href={proposalUrl(REPO_URL, locale)} target="_blank" rel="noreferrer">{f.developers}</a>}
    </main>
  )
}

export function VerifyStore({ t, locale }: { t: Strings; locale: Locale }) {
  return (
    <main>
      <div>
        <h1 tabIndex={-1}>{t.storeTitle}</h1>
        <p className="lead">{t.storeLead}</p>
      </div>
      <div className="card rows">
        {t.storeSteps.map(([title, detail], index) => (
          <Row key={title} title={title} lead={<span className="number solid">{index + 1}</span>}><p>{detail}</p></Row>
        ))}
      </div>
      <div className="card rows">
        <Row title={t.storeKeepTitle}><p>{t.storeKeepDetail}</p></Row>
      </div>
      {REPO_URL ? (
        <a className="button primary" href={storeApplicationUrl(REPO_URL, locale)} target="_blank" rel="noreferrer">{t.storeApply}</a>
      ) : (
        <p className="note">{t.proposalsClosed}</p>
      )}
    </main>
  )
}
