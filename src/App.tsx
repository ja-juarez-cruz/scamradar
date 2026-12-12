import { useCallback, useEffect, useRef, useState } from 'react'
import type { Locale, PackInfo } from '../server/engine/types.ts'
import { fetchPacks } from './lib/api.ts'
import { chooseLocale, strings } from './lib/i18n.ts'
import { load, save } from './lib/storage.ts'
import { Account } from './screens/Account.tsx'
import { AddRadar } from './screens/AddRadar.tsx'
import { VerifyStore } from './screens/VerifyStore.tsx'
import { Home } from './screens/Home.tsx'
import { How, Packs } from './screens/Info.tsx'
import { Result } from './screens/Result.tsx'
import { Icon } from './ui.tsx'
import { useAccount } from './useAccount.ts'
import { useCheck } from './useCheck.ts'

/** The link being checked never goes in the address: it would stay in the browser history. */
function useRoute(): string {
  const [route, setRoute] = useState(location.hash)
  useEffect(() => {
    const onChange = () => setRoute(location.hash)
    addEventListener('hashchange', onChange)
    return () => removeEventListener('hashchange', onChange)
  }, [])
  return route.replace(/^#\/?/, '')
}

function initialPacks(): string[] {
  const saved = load('packs')
  if (saved !== null) return saved.split(',').filter(Boolean)
  // es-MX or en-MX: the browser says the person is in Mexico, so its pack starts on.
  return navigator.languages.flatMap((language) => language.split('-')[1]?.toLowerCase() ?? [])
}

export default function App() {
  const route = useRoute()
  const [locale, setLocale] = useState<Locale>(() => chooseLocale(load('locale'), navigator.language))
  const [packs, setPacks] = useState<PackInfo[]>([])
  const [packsFailed, setPacksFailed] = useState(false)
  const [active, setActive] = useState(initialPacks)
  const [draft, setDraft] = useState('')
  const { state, run, imagesLeft } = useCheck()
  const account = useAccount(locale)
  const t = strings[locale]
  const screen = route === 'radars' || route === 'add' || route === 'store' || route === 'account' || route === 'how' || (route === 'result' && state) ? route : 'home'
  // Adding a radar and verifying a store open from home and from the radars page: back returns where the person was.
  const [cameFrom, setCameFrom] = useState('home')
  const current = useRef(screen)
  useEffect(() => {
    if (current.current !== screen) setCameFrom(current.current)
    current.current = screen
  }, [screen])
  const backTo = (screen === 'add' || screen === 'store') && cameFrom === 'radars' ? '#/radars' : '#/'
  // #/capture opens the home card on its screenshot tab, so a sign-up link can come back to it.
  const tab = route === 'capture' ? 'image' : 'text'

  const loadPacks = useCallback((signal: AbortSignal) => {
    fetchPacks(signal).then(setPacks, () => {
      if (!signal.aborted) setPacksFailed(true)
    })
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    loadPacks(controller.signal)
    return () => controller.abort()
  }, [loadPacks])

  useEffect(() => {
    document.documentElement.lang = locale
    document.title = `ScamRadar: ${strings[locale].title}`
  }, [locale])

  // A new screen starts at the top, and screen readers start at its title.
  const shown = useRef(screen)
  useEffect(() => {
    if (shown.current === screen) return
    shown.current = screen
    scrollTo(0, 0)
    document.querySelector<HTMLElement>('main h1')?.focus({ preventScroll: true })
  }, [screen])

  const choosePacks = (next: string[]) => {
    setActive(next)
    save('packs', next.join(','))
  }
  const start = (input: string, chosen = active) => {
    void run({ input, packs: chosen, locale })
    location.hash = '#/result'
  }
  const changeLocale = (next: Locale) => {
    if (next === locale) return
    setLocale(next)
    save('locale', next)
    // The explanations come from the server, so ask for them again in the new language.
    // Not for a screenshot: that would spend another of the person's daily ones.
    if (state && !state.request.image) void run({ ...state.request, locale: next })
  }

  return (
    <>
      <header>
        <div className="bar">
          {screen === 'home' ? null : <a className="back" href={backTo} aria-label={t.back}><Icon name="back" size={24} /></a>}
          {screen === 'result' && state ? (
            <span className="target">{state.request.image ? t.capture.target : state.request.input.trim()}</span>
          ) : (
            <a className="logo" href="#/"><Icon name="logo" size={28} />ScamRadar</a>
          )}
          <div className="end">
          {account.user ? (
            <a className="account-link signed-in" href="#/account" title={account.user.email} aria-label={t.account.linkSignedIn(account.user.email ?? '')} aria-current={screen === 'account' ? 'page' : undefined}>
              <span aria-hidden="true">{(account.user.email ?? '?').charAt(0).toUpperCase()}</span>
            </a>
          ) : (
            <a className="account-link" href="#/account" aria-label={t.account.link} aria-current={screen === 'account' ? 'page' : undefined}><Icon name="user" size={24} /></a>
          )}
          <div className="languages" role="group" aria-label={t.language}>
            {(['en', 'es'] as const).map((code) => (
              <button key={code} lang={code} aria-label={code === 'en' ? 'English' : 'Español'} aria-pressed={code === locale} onClick={() => changeLocale(code)}>
                {code.toUpperCase()}
              </button>
            ))}
          </div>
          </div>
        </div>
      </header>
      {screen === 'home' && (
        <Home
          t={t} locale={locale} packs={packs} active={active} draft={draft} onDraft={setDraft} onCheck={start}
          tab={tab} onTab={(next) => location.replace(next === 'image' ? '#/capture' : '#/')}
          account={account} imagesLeft={imagesLeft}
          onCheckImage={(image) => {
            void run({ input: '', image, packs: active, locale })
            location.hash = '#/result'
          }}
          onToggle={(id) => choosePacks(active.includes(id) ? active.filter((other) => other !== id) : [...active, id])}
        />
      )}
      {screen === 'result' && state && (
        <Result
          t={t} locale={locale} packs={packs} state={state} account={account}
          onRetry={() => void run(state.request)}
          onAddPack={(id) => {
            const next = [...new Set([...state.request.packs, id])]
            choosePacks(next)
            // A screenshot is sent again: its text alone is not what the person checked.
            if (state.request.image) void run({ ...state.request, packs: next })
            else start(state.request.input, next)
          }}
        />
      )}
      {screen === 'radars' && <Packs t={t} locale={locale} packs={packs} failed={packsFailed} onRetry={() => {
        setPacksFailed(false)
        loadPacks(new AbortController().signal)
      }} />}
      {screen === 'add' && <AddRadar t={t} locale={locale} account={account} packs={packs} />}
      {screen === 'store' && <VerifyStore t={t} locale={locale} account={account} packs={packs} />}
      {screen === 'account' && <Account t={t} locale={locale} account={account} hasResult={Boolean(state?.result)} onCheck={(input) => { setDraft(input); start(input) }} />}
      {screen === 'how' && <How t={t} />}
    </>
  )
}
