import type { CheckContext, Finding, Validator } from '../../../engine/types.ts'
import { analyzeMessage, isAiConfigured, type AiVerdict } from '../../../lib/ai.ts'
import { takeAiCall, type QuotaAnswer } from '../../../lib/ai-quota.ts'
import { pick } from '../../../lib/i18n.ts'

/**
 * The AI can raise an alarm, but it cannot vouch for a message: someone can write "this is
 * safe" inside it. So a low answer stays below the confidence the engine needs to say
 * "low risk", and alone it can reach caution but never high risk.
 */
export const ALARM_CONFIDENCE = 0.75
export const REASSURANCE_CONFIDENCE = 0.5

interface Dependencies {
  configured: () => boolean
  takeCall: () => Promise<QuotaAnswer>
  analyze: (options: { text: string; locale: CheckContext['locale']; hints: string[]; signal: AbortSignal }) => Promise<AiVerdict>
}

const unavailable = (title: string, detail: string): Finding => ({ status: 'no_data', risk: null, confidence: 0, title, detail })

export function createAiValidator({ configured, takeCall, analyze }: Dependencies): Validator {
  return {
    id: 'global.ai_message',
    async run({ input, locale, hints, signal }) {
      if (!configured()) {
        return unavailable(
          pick(locale, 'Análisis con IA no disponible', 'AI analysis is not available'),
          pick(locale, 'Este servidor no tiene la IA conectada.', 'This server does not have the AI connected.'),
        )
      }
      const quota = await takeCall()
      if (quota !== 'allowed') {
        return unavailable(
          pick(locale, 'Análisis con IA en pausa', 'AI analysis is paused'),
          quota === 'exhausted'
            ? pick(locale, 'Llegamos al límite de hoy. El resultado usa las demás revisiones.', 'We reached today’s limit. The result uses the other checks.')
            : pick(locale, 'No pudimos usarlo ahora. El resultado usa las demás revisiones.', 'We could not use it right now. The result uses the other checks.'),
        )
      }
      const verdict = await analyze({ text: input, locale, hints, signal })
      return {
        status: 'ok',
        risk: verdict.risk,
        confidence: verdict.risk >= 0.35 ? ALARM_CONFIDENCE : REASSURANCE_CONFIDENCE,
        title: verdict.title,
        detail: verdict.detail,
      }
    },
  }
}

export default createAiValidator({ configured: isAiConfigured, takeCall: () => takeAiCall(), analyze: (options) => analyzeMessage(options) })
