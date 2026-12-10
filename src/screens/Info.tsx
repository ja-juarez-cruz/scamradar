import type { Locale, PackInfo } from '../../server/engine/types.ts'
import type { Strings } from '../lib/i18n.ts'
import { Icon, PackBadge, Row } from '../ui.tsx'

export function Packs({ t, locale, packs, failed, onRetry }: { t: Strings; locale: Locale; packs: PackInfo[]; failed: boolean; onRetry: () => void }) {
  return (
    <main className="narrow">
      <h1 tabIndex={-1}>{t.packsTitle}</h1>
      {packs.length > 0 ? (
        <div className="card rows">
          {packs.map((pack) => {
            const status = pack.always ? 'always' : pack.status
            return (
              <Row key={pack.id} lead={<PackBadge id={pack.id} always={pack.always} />} title={pack.name[locale]} end={<span className={`tag ${status}`}>{t.status[status]}</span>}>
                <ul>{pack.validators.map(({ id, label }) => <li key={id}>{label[locale]}</li>)}</ul>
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
    </main>
  )
}

export function How({ t }: { t: Strings }) {
  return (
    <main className="narrow">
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
