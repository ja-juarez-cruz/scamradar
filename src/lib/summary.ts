import type { CheckResult, Locale } from '../../server/engine/types.ts'
import { strings } from './i18n.ts'

/** Breaks links so that nobody opens a suspicious one from a shared message. */
export const defang = (text: string) => text.replace(/https?:\/\//gi, '').replace(/(\S)\.(?=\S)/g, '$1[.]')

const verdict = (result: CheckResult, locale: Locale) => {
  const level = strings[locale].levels[result.level]
  return result.level === 'inconclusive' ? level : `${level} (${result.score}/100)`
}

export const shareText = (result: CheckResult, locale: Locale) =>
  `ScamRadar: ${defang(result.input)}\n${verdict(result, locale)}. ${result.headline}.\n${strings[locale].legal}`

/** Plain text to attach to a complaint. Keeps the address exact, because it is evidence. */
export function complaintSummary(result: CheckResult, locale: Locale, now: Date): string {
  const t = strings[locale]
  const alerts = result.signals.filter(({ status, risk }) => status === 'ok' && (risk ?? 0) > 0)
  return [
    t.summary,
    `${t.date}: ${now.toLocaleString(locale === 'es' ? 'es-MX' : 'en-US')}`,
    `${t.checked}: ${result.input}`,
    `${t.result}: ${verdict(result, locale)}`,
    ...alerts.map(({ title, detail }) => `- ${title}. ${detail}`),
    t.legal,
  ].join('\n')
}

/** "55 5242 5100 ext. 5086" dials the number, waits, then dials the extension. */
export const telHref = (phone: string) => {
  const [number, extension] = phone.split(/ext\.?/i)
  return `tel:${number.replace(/[^\d+]/g, '')}${extension ? `,${extension.replace(/\D/g, '')}` : ''}`
}
