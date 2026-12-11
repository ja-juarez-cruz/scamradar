import type { CheckResult, Signal } from '../engine/types.ts'

/**
 * One line per check, to see how the engine behaves. It never holds what the person
 * pasted, nor a title or detail: those can quote the link or the message.
 */
export function checkSummary(result: CheckResult, finishedMs: Map<string, number>, totalMs: number, locale: string) {
  const round = (value: number | null) => (value === null ? null : Math.round(value * 100) / 100)
  return {
    event: 'check_done',
    input_type: result.inputType,
    has_link: result.signals.some(({ validatorId }) => validatorId.endsWith('domain_age')),
    locale,
    packs: result.packs,
    suggested: result.suggestedPacks,
    level: result.level,
    score: result.score,
    score_global_only: result.scoreGlobalOnly,
    degraded: result.degraded,
    ms: totalMs,
    checks: result.signals.map(({ validatorId, status, risk, confidence }: Signal) => ({
      id: validatorId, status, risk: round(risk), confidence: round(confidence), ms: finishedMs.get(validatorId) ?? null,
    })),
  }
}
