import type { Locale } from '../../server/engine/types.ts'
import { strings } from './i18n.ts'

/** Public GitHub repository, such as https://github.com/owner/name. While empty, the app takes no proposals. */
export const REPO_URL = ''

/** Opens a GitHub issue with the questions already written. Nothing is sent until the person submits it. */
export function proposalUrl(repo: string, locale: Locale): string {
  const t = strings[locale]
  const body = t.needs.map(([title, detail]) => `## ${title}\n${detail}\n\n- `).join('\n\n')
  return `${repo}/issues/new?${new URLSearchParams({ title: t.proposalTitle, body })}`
}
