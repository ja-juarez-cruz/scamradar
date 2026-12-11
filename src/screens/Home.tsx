import { useState, type FormEvent } from 'react'
import type { Locale, PackInfo } from '../../server/engine/types.ts'
import type { Strings } from '../lib/i18n.ts'
import { Flag, Icon } from '../ui.tsx'

const EXAMPLES = { lookalike: 'c0ppel.shop', official: 'coppel.com', social: 'instagram.com' } as const

interface Props {
  t: Strings
  locale: Locale
  packs: PackInfo[]
  active: string[]
  draft: string
  onDraft: (text: string) => void
  onToggle: (id: string) => void
  onCheck: (input: string) => void
}

export function Home({ t, locale, packs, active, draft, onDraft, onToggle, onCheck }: Props) {
  const [empty, setEmpty] = useState(false)
  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (draft.trim()) onCheck(draft)
    else setEmpty(true)
  }

  return (
    <main>
      <div>
        <h1 tabIndex={-1}>{t.title}</h1>
        <p className="lead">{t.subtitle}</p>
      </div>

      <form className="card ask" onSubmit={submit} noValidate>
        <label htmlFor="input">{t.inputLabel}</label>
        <textarea
          id="input"
          rows={3}
          maxLength={5000}
          value={draft}
          placeholder={t.placeholder}
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={empty}
          aria-describedby={empty ? 'input-error' : undefined}
          onChange={(event) => {
            onDraft(event.target.value)
            setEmpty(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) submit(event)
          }}
        />
        {empty && <p id="input-error" className="field-error" role="alert">{t.empty}</p>}
        <div className="pair">
          <button className="button primary">{t.check}</button>
          <a className="button" href="#/capture" aria-label={t.capture.link}><Icon name="camera" size={20} />{t.capture.short}</a>
        </div>
      </form>

      {packs.length > 0 && (
        <section className="stack" aria-labelledby="countries">
          <h2 id="countries" className="label">{t.packs}</h2>
          <div className="chips">
            {packs.map((pack) =>
              pack.always ? (
                <span key={pack.id} className="chip fixed"><Icon name="globe" size={16} />{t.radar(pack.name[locale])}</span>
              ) : (
                <button key={pack.id} className="chip" aria-pressed={active.includes(pack.id)} onClick={() => onToggle(pack.id)}>
                  {active.includes(pack.id) ? <Icon name="check" size={16} /> : pack.flag && <Flag flag={pack.flag} />}
                  {t.radar(pack.name[locale])}
                </button>
              ),
            )}
            <a className="chip add" href="#/add"><Icon name="plus" size={16} />{t.addShort}</a>
          </div>
        </section>
      )}

      <section className="stack" aria-labelledby="examples">
        <h2 id="examples" className="label">{t.tryExample}</h2>
        <div className="chips">
          {(Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[]).map((key) => (
            <button key={key} className="chip" onClick={() => { onDraft(EXAMPLES[key]); onCheck(EXAMPLES[key]) }}>
              {t.examples[key]}
            </button>
          ))}
        </div>
      </section>

      <nav className="links">
        <a href="#/radars">{t.packs}</a>
        <a href="#/store">{t.verifyStore}</a>
        <a href="#/how">{t.how}</a>
      </nav>
    </main>
  )
}
