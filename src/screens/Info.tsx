import type { Locale, PackInfo } from '../../server/engine/types.ts'
import type { Strings } from '../lib/i18n.ts'
import { Icon, PackBadge, Row } from '../ui.tsx'

export function Packs({ t, locale, packs, failed, onRetry }: { t: Strings; locale: Locale; packs: PackInfo[]; failed: boolean; onRetry: () => void }) {
  return (
    <main>
      <h1 tabIndex={-1}>{t.packsTitle}</h1>
      {packs.length > 0 ? (
        <div className="card rows">
          {packs.map((pack) => {
            const status = pack.always ? 'always' : pack.status
            return (
              <Row key={pack.id} lead={<PackBadge id={pack.id} always={pack.always} />} title={t.radar(pack.name[locale])} end={<span className={`tag ${status}`}>{t.status[status]}</span>}>
                <h2>{t.inside.checks}</h2>
                <ul>{pack.validators.map(({ id, label }) => <li key={id}>{label[locale]}</li>)}</ul>
                {pack.brands.length > 0 && <><h2>{t.inside.brands}</h2><p>{pack.brands.join(', ')}</p></>}
                {pack.officialSites.length > 0 && <><h2>{t.inside.sites}</h2><ul>{pack.officialSites.map((site) => <li key={site}>{site}</li>)}</ul></>}
                {pack.verifiedStores.length > 0 && <><h2>{t.inside.stores}</h2><p>{pack.verifiedStores.join(', ')}</p></>}
                {pack.links.length > 0 && (
                  <>
                    <h2>{t.inside.links}</h2>
                    <ul>
                      {pack.links.map(({ title, url }) => (
                        <li key={url}>{title[locale]}: <a href={url} target="_blank" rel="noreferrer">{new URL(url).hostname.replace(/^www\./, '')}</a></li>
                      ))}
                    </ul>
                  </>
                )}
              </Row>
            )
          })}
        </div>
      ) : failed ? (
        <section className="card" role="alert">
          <p>{t.errors.network}</p>
          <button className="button primary" onClick={onRetry}>{t.retry}</button>
        </section>
      ) : (
        <p role="status">{t.loading}</p>
      )}
      <a className="button" href="#/add">{t.addTitle}</a>
      <a className="button" href="#/store">{t.verifyStore}</a>
    </main>
  )
}

export function How({ t }: { t: Strings }) {
  return (
    <main>
      <h1 tabIndex={-1}>{t.howTitle}</h1>
      <div className="card rows">
        {t.steps.map(([title, detail], index) => (
          <Row key={title} title={title} lead={<span className="number solid">{index + 1}</span>}><p>{detail}</p></Row>
        ))}
      </div>
      <ul className="promises">
        {t.promises.map((promise) => (
          <li key={promise}><span className="mark clear"><Icon name="check" size={16} /></span>{promise}</li>
        ))}
      </ul>
      <a className="button primary" href="#/">{t.check}</a>
    </main>
  )
}
