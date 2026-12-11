import type { Locale } from '../../server/engine/types.ts'
import type { Strings } from '../lib/i18n.ts'
import { proposalUrl, REPO_URL, storeApplicationUrl } from '../lib/proposal.ts'
import { Row } from '../ui.tsx'

export function AddRadar({ t, locale }: { t: Strings; locale: Locale }) {
  return (
    <main>
      <div>
        <h1 tabIndex={-1}>{t.addTitle}</h1>
        <p className="lead">{t.addLead}</p>
      </div>
      <section className="stack" aria-labelledby="needs">
        <h2 id="needs" className="label">{t.needsTitle}</h2>
        <div className="card rows">
          {t.needs.map(([title, detail], index) => (
            <Row key={title} title={title} lead={<span className="number solid">{index + 1}</span>}><p>{detail}</p></Row>
          ))}
        </div>
      </section>
      <div className="card rows">
        <Row title={t.reviewTitle}><p>{t.reviewDetail}</p></Row>
      </div>
      {REPO_URL ? (
        <a className="button primary" href={proposalUrl(REPO_URL, locale)} target="_blank" rel="noreferrer">{t.propose}</a>
      ) : (
        <p className="note">{t.proposalsClosed}</p>
      )}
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
