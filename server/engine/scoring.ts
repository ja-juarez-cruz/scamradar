import type { InputType, Level, Signal } from './types.ts'

/** A signal plus what its manifest entry says about it. */
export interface ScoredSignal {
  signal: Signal
  weight: number
  inputs: InputType[]
}

const CRITICAL_MINIMUM = 85
const CAUTION_FROM = 35
const HIGH_FROM = 70
/** Below this, "nothing found" is not enough to tell someone the risk is low. */
const CONCLUSIVE_CONFIDENCE = 0.7

const isUsable = ({ signal }: ScoredSignal) => signal.status === 'ok' && signal.risk !== null

/**
 * 100 × (1 − Π(1 − weight × risk × confidence)).
 * Each piece of evidence can only raise the score: a clean check never hides a bad one.
 */
export function computeScore(signals: ScoredSignal[]): number {
  const usable = signals.filter(isUsable)
  const doubt = usable.reduce(
    (rest, { signal, weight }) => rest * (1 - weight * (signal.risk ?? 0) * signal.confidence),
    1,
  )
  const score = Math.round(100 * (1 - doubt))
  return usable.some(({ signal }) => signal.critical) ? Math.max(score, CRITICAL_MINIMUM) : score
}

/** `low` needs a confident check of the very thing the user pasted, not just of a link inside it. */
export function computeLevel(score: number, signals: ScoredSignal[], type: InputType): Level {
  if (score >= HIGH_FROM) return 'high'
  if (score >= CAUTION_FROM) return 'caution'
  const conclusive = signals.some(
    (entry) =>
      isUsable(entry) && entry.inputs.includes(type) && entry.signal.confidence >= CONCLUSIVE_CONFIDENCE,
  )
  return conclusive ? 'low' : 'inconclusive'
}
