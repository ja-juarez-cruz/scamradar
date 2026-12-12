import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'
import { ALARM_CONFIDENCE, REASSURANCE_CONFIDENCE } from './ai_message.ts'

/** Hands the engine what the AI read in the screenshot. Like a message, it can alarm but not vouch. */
const validator: Validator = {
  id: 'global.ai_image',
  async run({ image, locale }): Promise<Finding> {
    if (!image) {
      return {
        status: 'no_data', risk: null, confidence: 0,
        title: pick(locale, 'Sin captura que analizar', 'No screenshot to analyze'),
        detail: pick(locale, 'Esta revisión solo usa capturas.', 'This check only uses screenshots.'),
      }
    }
    if (image.risk === null) {
      return {
        status: 'no_data', risk: null, confidence: 0,
        title: pick(locale, 'La IA no dio su opinión', 'The AI gave no opinion'),
        detail: pick(
          locale,
          'Leímos el texto y los links de la captura, y las demás revisiones los usan, pero la IA no pudo valorar el anuncio.',
          'We read the words and links in the screenshot, and the other checks use them, but the AI could not judge the ad.',
        ),
      }
    }
    return {
      status: 'ok',
      risk: image.risk,
      confidence: image.risk >= 0.35 ? ALARM_CONFIDENCE : REASSURANCE_CONFIDENCE,
      title: image.title,
      detail: image.detail,
    }
  },
}

export default validator
