import type { Locale } from '../../server/engine/types.ts'
import { strings } from './i18n.ts'

/** Public GitHub repository, such as https://github.com/owner/name. While empty, the app takes no proposals. */
export const REPO_URL = 'https://github.com/ja-juarez-cruz/scamradar'

/** Opens a GitHub issue with the questions already written. Nothing is sent until the person submits it. */
export function issueUrl(repo: string, title: string, sections: string[][]): string {
  const body = sections.map(([heading, detail]) => `## ${heading}\n${detail}\n\n- `).join('\n\n')
  return `${repo}/issues/new?${new URLSearchParams({ title, body })}`
}

export const proposalUrl = (repo: string, locale: Locale) => issueUrl(repo, strings[locale].proposalTitle, strings[locale].needs)

export const storeApplicationUrl = (repo: string, locale: Locale) =>
  issueUrl(repo, strings[locale].storeIssueTitle, strings[locale].storeIssue)
