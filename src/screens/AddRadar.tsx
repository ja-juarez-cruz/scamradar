import { useEffect, useState, type FormEvent } from 'react'
import type { Locale, PackInfo } from '../../server/engine/types.ts'
import { proposeRadar, siteUrl, type Site } from '../lib/account.ts'
import { fetchRadarVotes, type RadarVote } from '../lib/api.ts'
import type { Strings } from '../lib/i18n.ts'
import { proposalUrl, REPO_URL, storeApplicationUrl } from '../lib/proposal.ts'
import { Icon, Row } from '../ui.tsx'
import type { Account } from '../useAccount.ts'
import { SignInForm } from './Account.tsx'

// Where scams in Spanish and English reach people first. Countries that already have a radar are left out.
const COUNTRIES = ['AR', 'BO', 'BR', 'CA', 'CL', 'CO', 'CR', 'CU', 'DE', 'DO', 'EC', 'ES', 'FR', 'GB', 'GT', 'HN', 'IT', 'MX', 'NI', 'PA', 'PE', 'PR', 'PT', 'PY', 'SV', 'US', 'UY', 'VE']

const emptySites = (count: number): Site[] => Array.from({ length: count }, () => ({ name: '', url: '' }))

/** Rows of name and official site. A row counts once both are filled. */
function SiteRows({ t, id, sites, max, addLabel, onChange }: { t: Strings; id: string; sites: Site[]; max: number; addLabel: string; onChange: (sites: Site[]) => void }) {
  const f = t.radarForm
  const set = (index: number, change: Partial<Site>) => onChange(sites.map((site, other) => (other === index ? { ...site, ...change } : site)))
  return (
    <>
      {sites.map((site, index) => (
        <div key={index} className="pair site-row">
          <input aria-label={`${f.name} ${index + 1}`} placeholder={f.name} maxLength={80} value={site.name} onChange={(event) => set(index, { name: event.target.value })} />
          <input aria-label={`${f.site} ${index + 1}`} placeholder={f.site} inputMode="url" autoCapitalize="none" spellCheck={false} maxLength={300} value={site.url} onChange={(event) => set(index, { url: event.target.value })} id={index === 0 ? id : undefined} />
        </div>
      ))}
      {sites.length < max && <button type="button" className="button" onClick={() => onChange([...sites, ...emptySites(1)])}><Icon name="plus" size={18} />{addLabel}</button>}
    </>
  )
}

function ProposalForm({ t, locale, taken }: { t: Strings; locale: Locale; taken: string[] }) {
  const f = t.radarForm
  const names = new Intl.DisplayNames([locale], { type: 'region' })
  const countries = COUNTRIES.filter((code) => !taken.includes(code)).map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) => a.name.localeCompare(b.name, locale))
  const [country, setCountry] = useState('')
  const [brands, setBrands] = useState(emptySites(3))
  const [reportTo, setReportTo] = useState(emptySites(1))
  const [scams, setScams] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ text: string; good: boolean } | null>(null)

  // Blank rows are ignored; a row with only one of its two fields is a mistake to show.
  const read = (sites: Site[]) => {
    const filled = sites.filter(({ name, url }) => name.trim() || url.trim())
    const valid = filled.flatMap(({ name, url }) => {
      const site = siteUrl(url)
      return name.trim() && site ? [{ name: name.trim(), url: site }] : []
    })
    return valid.length === filled.length ? valid : null
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const goodBrands = read(brands)
    const goodReports = read(reportTo)
    if (!goodBrands || !goodReports) return setMessage({ text: f.badSite, good: false })
    if (!country || goodBrands.length === 0) return setMessage({ text: f.needBrand, good: false })
    setBusy(true)
    setMessage(null)
    const name = names.of(country) ?? country
    try {
      const answer = await proposeRadar({ country, brands: goodBrands, reportTo: goodReports, scams })
      setMessage(answer === 'limit' ? { text: f.limit, good: false } : { text: answer === 'already' ? f.already(name) : f.done(name), good: true })
      if (answer !== 'limit') {
        setBrands(emptySites(3))
        setReportTo(emptySites(1))
        setScams('')
      }
    } catch {
      setMessage({ text: f.failed, good: false })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card stack ask" onSubmit={submit} noValidate>
      <label htmlFor="country">{f.country}</label>
      <select id="country" required value={country} onChange={(event) => setCountry(event.target.value)}>
        <option value="" disabled>{f.chooseCountry}</option>
        {countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
      </select>

      <label htmlFor="brand-site">{f.brandsTitle}</label>
      <p className="small">{f.brandsHint}</p>
      <SiteRows t={t} id="brand-site" sites={brands} max={10} addLabel={f.addBrand} onChange={setBrands} />

      <label htmlFor="report-site">{f.reportTitle}</label>
      <p className="small">{f.reportHint}</p>
      <SiteRows t={t} id="report-site" sites={reportTo} max={5} addLabel={f.addReport} onChange={setReportTo} />

      <label htmlFor="scams">{f.scamsTitle}</label>
      <textarea id="scams" rows={3} maxLength={1000} placeholder={f.scamsPlaceholder} value={scams} onChange={(event) => setScams(event.target.value)} />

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
