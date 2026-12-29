import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import type { Locale, PackInfo } from '../../server/engine/types.ts'
import type { Strings } from '../lib/i18n.ts'
import { Flag, Icon, RadarSweep } from '../ui.tsx'
import type { Account } from '../useAccount.ts'
import { SignInForm } from './SignIn.tsx'
import { CapturePanel } from './Capture.tsx'

export type Tab = 'text' | 'image'
const TABS: Tab[] = ['text', 'image']

const EXAMPLES = { lookalike: 'c0ppel.shop', official: 'coppel.com' } as const
/** Both examples are about a Mexican store, which only this radar knows. */
const EXAMPLES_RADAR = 'mx'

interface Props {
  t: Strings
  locale: Locale
  packs: PackInfo[]
  active: string[]
  draft: string
  onDraft: (text: string) => void
  onToggle: (id: string) => void
  onCheck: (input: string) => void
  /** One check at a time: a link or message, or a screenshot. Never both. */
  tab: Tab
  onTab: (tab: Tab) => void
  account: Account
  imagesLeft?: number
  onCheckImage: (image: string) => void
}

export function Home({ t, locale, packs, active, draft, onDraft, onToggle, onCheck, tab, onTab, account, imagesLeft, onCheckImage }: Props) {
  const [empty, setEmpty] = useState(false)
  // A radar just switched on sweeps for a moment before showing its check mark.
  const [warming, setWarming] = useState<string | null>(null)
  const toggle = (id: string) => {
    if (!active.includes(id)) {
      setWarming(id)
      setTimeout(() => setWarming((current) => (current === id ? null : current)), 1200)
    }
    onToggle(id)
  }
  const tabs = useRef<Record<Tab, HTMLButtonElement | null>>({ text: null, image: null })
  // Arrow keys move between tabs, as screen reader users expect from a tab list.
  const onTabKey = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const next = event.key === 'Home' ? TABS[0] : event.key === 'End' ? TABS[TABS.length - 1] : step ? TABS[(TABS.indexOf(tab) + step + TABS.length) % TABS.length] : null
    if (!next) return
    event.preventDefault()
    onTab(next)
    tabs.current[next]?.focus()
  }
  const input = useRef<HTMLTextAreaElement>(null)
  // An example goes into the box, so people see what is checked; they press Check themselves.
  const tryExample = (example: string) => {
    onDraft(example)
    if (!active.includes(EXAMPLES_RADAR) && packs.some(({ id }) => id === EXAMPLES_RADAR)) toggle(EXAMPLES_RADAR)
    setEmpty(false)
    const box = input.current
    if (!box) return
    box.scrollIntoView({ behavior: 'smooth', block: 'center' })
    box.focus({ preventScroll: true })
    box.classList.remove('filled')
    void box.offsetWidth
    box.classList.add('filled')
  }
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
        {tab === 'text' && <p className="examples small">
          {t.tryExample}{' '}
          {(Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[]).map((key, index) => (
            <span key={key}>
              {index > 0 && ` ${t.or} `}
              <button type="button" className="text-link" onClick={() => tryExample(EXAMPLES[key])} title={t.examples[key]} aria-label={`${t.examples[key]}: ${EXAMPLES[key]}`}>{EXAMPLES[key]}</button>
            </span>
          ))}
        </p>}
      </div>

      <div className="card ask">
        <div className="tabs" role="tablist" aria-label={t.tabs.label} onKeyDown={onTabKey}>
          {TABS.map((id) => (
            <button
              key={id} id={`tab-${id}`} ref={(element) => { tabs.current[id] = element }} type="button" role="tab" className="tab"
              aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => onTab(id)}
            >
              <Icon name={id === 'text' ? 'link' : 'camera'} size={18} />{t.tabs[id]}
            </button>
          ))}
        </div>
        <form id="panel-text" className="stack" role="tabpanel" aria-labelledby="tab-text" hidden={tab !== 'text'} onSubmit={submit} noValidate>
          <label htmlFor="input">{t.inputLabel}</label>
          <textarea
            id="input"
            ref={input}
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
          <button className="button primary">{t.check}</button>
        </form>
        <div id="panel-image" className="stack" role="tabpanel" aria-labelledby="tab-image" hidden={tab !== 'image'}>
          <CapturePanel t={t} account={account} imagesLeft={imagesLeft} onCheck={onCheckImage} />
        </div>
      </div>
      {tab === 'image' && account.available && account.user === null && (
        <SignInForm t={t} locale={locale} onSignedIn={account.refresh} startWith="up" />
      )}

      {packs.length > 0 && (
        <section className="stack" aria-labelledby="countries">
          <h2 id="countries" className="label">{t.packs}</h2>
          <div className="chips">
            {packs.map((pack) =>
              pack.always ? (
                <span key={pack.id} className="chip fixed"><Icon name="globe" size={16} />{t.radar(pack.name[locale])}</span>
              ) : (
                <button key={pack.id} className="chip" aria-pressed={active.includes(pack.id)} onClick={() => toggle(pack.id)}>
                  {warming === pack.id ? <RadarSweep size={18} /> : active.includes(pack.id) ? <Icon name="check" size={16} /> : pack.flag && <Flag flag={pack.flag} />}
                  {t.radar(pack.name[locale])}
                </button>
              ),
            )}
            <a className="chip add" href="#/add"><Icon name="plus" size={16} />{t.addShort}</a>
          </div>
        </section>
      )}


      <nav className="links">
        <a href="#/radars">{t.packs}</a>
        <a href="#/store">{t.verifyStore}</a>
        <a href="#/how">{t.how}</a>
      </nav>
    </main>
  )
}
