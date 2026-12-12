import { useState } from 'react'
import type { CheckResult, Locale, PackInfo, Signal } from '../../server/engine/types.ts'
import type { Strings } from '../lib/i18n.ts'
import { complaintSummary, shareText, telHref } from '../lib/summary.ts'
import { Flag, Icon, PackBadge, RadarSweep, Row, type BlipTone } from '../ui.tsx'
import type { Account } from '../useAccount.ts'
import type { CheckState } from '../useCheck.ts'
import { SaveReport } from './SaveReport.tsx'

interface Props {
  t: Strings
  locale: Locale
  packs: PackInfo[]
  state: CheckState
  account: Account
  onRetry: () => void
  onAddPack: (id: string) => void
}

const isAlert = ({ status, risk }: Signal) => status === 'ok' && (risk ?? 0) > 0


function Verdict({ t, result }: { t: Strings; result: CheckResult }) {
  const unknown = result.level === 'inconclusive'
  return (
    <section className={`verdict ${result.level}`}>
      <div className="score">
        {unknown ? <Icon name="question" size={44} /> : <><strong>{result.score}</strong><span>{t.of100}</span></>}
      </div>
      <div>
        <p className="level">
          {!unknown && <Icon name={result.level === 'low' ? 'check' : 'warn'} size={18} />}
          {t.levels[result.level]}
        </p>
        <h1 tabIndex={-1}>{result.headline}</h1>
        <p>{t.advice[result.level]}</p>
      </div>
    </section>
  )
}

function SignalMark({ t, signal }: { t: Strings; signal?: Signal }) {
  if (!signal) return <span className="mark pending" role="img" aria-label={t.marks.pending} />
  if (isAlert(signal)) return <span className="mark alert" role="img" aria-label={t.marks.alert}>!</span>
  if (signal.info) return <span className="mark info" role="img" aria-label={t.marks.info}>i</span>
  if (signal.status === 'ok') return <span className="mark clear" role="img" aria-label={t.marks.clear}><Icon name="check" size={16} /></span>
  return <span className="mark none" role="img" aria-label={t.marks.none}>–</span>
}

export function Result({ t, locale, packs, state, account, onRetry, onAddPack }: Props) {
  const [notice, setNotice] = useState('')
  const { checks, signals, result, error } = state

  if (error) {
    return (
      <main>
        <section className="card" role="alert">
          <h1 tabIndex={-1}>{t.errorTitle}</h1>
          <p>{t.errors[error]}</p>
          <button className="button primary" onClick={onRetry}>{t.retry}</button>
        </section>
      </main>
    )
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      setNotice(t.copied)
    } catch {
      setNotice(t.copyFailed)
    }
  }
  const share = async (text: string) => {
    if (!navigator.share) return copy(text)
    try {
      await navigator.share({ text })
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) await copy(text)
    }
  }

  const info = (id: string) => packs.find((pack) => pack.id === id)
  const nameOf = (id: string) => info(id)?.name[locale] ?? id.toUpperCase()
  const suggested = result?.suggestedPacks.find((id) => !result.packs.includes(id))
  const radarOf = (id: string) => t.radar(nameOf(id))
  // Country radars first: they are what makes this result different.
  const groups = [...new Set(checks.map(({ pack }) => pack))].toReversed()
  const local = groups.filter((id) => id !== 'global').map(radarOf).join(' + ')

  return (
    <main>
      <div className="stack-l">
        {result ? (
          <Verdict t={t} result={result} />
        ) : (
          <section className="verdict waiting">
            <div className="score"><RadarSweep blips={signals.filter(({ quiet }) => !quiet).map((signal): BlipTone => (isAlert(signal) ? 'alert' : signal.status === 'ok' ? 'clear' : 'none'))} /></div>
            <h1 tabIndex={-1}>{t.checking}</h1>
          </section>
        )}

        {result?.inputType === 'image' && result.input && (
          <div className="card rows">
            <Row title={t.capture.read}><p className="target-text">{result.input}</p></Row>
          </div>
        )}

        {suggested && (
          <section className="hint">
            <p>{t.suggest(nameOf(suggested))}</p>
            <button className="button" onClick={() => onAddPack(suggested)}>{info(suggested)?.flag && <Flag flag={info(suggested)!.flag!} />}{t.addRadar(radarOf(suggested))}</button>
          </section>
        )}

        {groups.map((id) => (
          <section key={id} className="stack">
            <h2 className="group">
              <PackBadge id={id} always={info(id)?.always ?? id === 'global'} flag={info(id)?.flag} />
              {radarOf(id)}
              {result && <span>{t.alerts(signals.filter((signal) => signal.pack === id && isAlert(signal)).length)}</span>}
            </h2>
            <div className="card rows">
              {checks.filter(({ pack }) => pack === id).map((check) => {
                const signal = signals.find(({ validatorId }) => validatorId === check.id)
                if (signal?.quiet) return null
                const mark = <SignalMark t={t} signal={signal} />
                return signal ? (
                  <Row key={check.id} lead={mark} title={signal.title}>
                    <p>{signal.detail}</p>
                    {signal.links && signal.links.length > 0 && (
                      <div className="actions">
                        {signal.links.map(({ label, url }) => <a key={url} className="button" href={url} target="_blank" rel="noreferrer">{label}</a>)}
                      </div>
                    )}
                  </Row>
                ) : (
                  <div key={check.id} className="row waiting-row">{mark}<span className="row-title">{check.label}</span></div>
                )
              })}
            </div>
          </section>
        ))}

        {result && (
          <>
            {(result.level === 'caution' || result.level === 'high') && (
              <div className="card rows">
                <Row title={t.paid}>
                  <div>
                    {result.afterFraud.map(({ title, detail, url, phone }, index) => (
                      <Row key={title} title={title} lead={<span className="number">{index + 1}</span>}>
                        <p>{detail}</p>
                        {(phone || url) && (
                          <div className="actions">
                            {phone && <a className="button" href={telHref(phone)}>{t.call(phone)}</a>}
                            {url && <a href={url} target="_blank" rel="noreferrer">{t.site}</a>}
                          </div>
                        )}
                      </Row>
                    ))}
                  </div>
                  <button className="button" onClick={() => copy(complaintSummary(result, locale, new Date()))}>{t.copySummary}</button>
                </Row>
              </div>
            )}
            {result.score !== result.scoreGlobalOnly && (
              <div className="card rows">
                <Row title={t.compare(local)}>
                  <Meter label={t.only(radarOf('global'))} value={result.scoreGlobalOnly} />
                  <Meter label={t.together(local)} value={result.score} />
                </Row>
              </div>
            )}
            {result.degraded && <p className="small">{t.degraded}</p>}
            <SaveReport key={`${result.input}|${result.packs.join()}`} t={t} account={account} result={result} radarOf={radarOf} />
            <div className="pair">
              <button className="button" onClick={() => share(shareText(result, locale))}>{t.share}</button>
              <a className="button primary" href="#/">{t.another}</a>
            </div>
            <p className="small">{t.legal}</p>
          </>
        )}
      </div>
      <p className="visually-hidden" role="status">{result ? `${t.levels[result.level]}. ${result.headline}` : t.checking}</p>
      <p className={notice ? 'toast' : 'visually-hidden'} role="status" onAnimationEnd={() => setNotice('')}>{notice}</p>
    </main>
  )
}

function Meter({ label, value }: { label: string; value: number }) {
  return (
    <div className="meter">
      <span>{label}</span><strong>{value}</strong>
      <div><i style={{ width: `${value}%` }} className={value >= 70 ? 'high' : value >= 35 ? 'caution' : 'low'} /></div>
    </div>
  )
}
