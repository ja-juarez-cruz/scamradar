import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'
import { FeedCache, matchFeed } from '../../../lib/phish-feed.ts'

/** OpenPhish's community feed: free for non-commercial use, updated every 12 hours. */
export const openPhishFeed = new FeedCache('https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt')

const validator: Validator = {
  id: 'global.openphish',
  async run({ url, locale, signal }): Promise<Finding> {
    if (!url) {
      return { status: 'no_data', risk: null, confidence: 0, title: pick(locale, 'Sin link que buscar', 'No link to look up'), detail: '' }
    }
    const match = matchFeed(await openPhishFeed.get(signal), url)
    if (match === 'page') {
      return {
        status: 'ok', risk: 1, confidence: 0.95, critical: true,
        title: pick(locale, 'Reportado como phishing', 'Reported as phishing'),
        detail: pick(locale, 'Esta dirección está en la lista pública de OpenPhish de sitios que roban contraseñas o datos.', 'This address is on OpenPhish’s public list of sites that steal passwords or data.'),
      }
    }
    if (match === 'site') {
      return {
        status: 'ok', risk: 0.8, confidence: 0.8,
        title: pick(locale, 'Este sitio tiene páginas de phishing', 'This site has phishing pages'),
        detail: pick(locale, 'Otra página del mismo sitio está en la lista de OpenPhish. Puede ser un sitio falso o uno hackeado.', 'Another page of the same site is on OpenPhish’s list. It may be fake or hacked.'),
      }
    }
    return {
      status: 'ok', risk: 0, confidence: 0.3,
      title: pick(locale, 'No aparece en listas de phishing', 'Not on phishing lists'),
      detail: pick(locale, 'La lista solo incluye sitios ya reportados: uno nuevo puede no estar.', 'The list only has sites already reported: a new one may be missing.'),
    }
  },
}

export default validator
