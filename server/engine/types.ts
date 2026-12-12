export type InputType = 'url' | 'phone' | 'text' | 'image' | 'rfc' | 'app'
export type Locale = 'es' | 'en'
export type LocalText = Record<Locale, string>

/** What the AI answers about a message. */
export interface AiVerdict {
  /** 0 (no scam signs) to 1 (clear scam signs). */
  risk: number
  title: string
  detail: string
}

/**
 * What the AI read in a screenshot of an ad, plus its verdict. The risk is null when the model
 * read the image but gave no verdict: its words and links are still checked.
 */
export interface ImageReading extends Omit<AiVerdict, 'risk'> {
  risk: number | null
  /** The words the ad shows, so the country checks can read them too. */
  text: string
  /** Web addresses written in the image, as shown. */
  links: string[]
}

/** What the engine hands to every validator. */
export interface CheckContext {
  input: string
  /** What the user pasted. A `text` can also carry a `url` found inside it. */
  type: InputType
  url?: URL
  locale: Locale
  /** What the active packs tell the AI to watch for in their country. */
  hints: string[]
  /** Official brand domains and verified stores of the active packs: reports do not lower them. */
  protectedDomains: string[]
  /** For a screenshot: what the AI read in it. `input` is then its text, and `url` its first link. */
  image?: ImageReading
  signal: AbortSignal
}

/** What a validator answers. The engine adds `validatorId` and `pack`. */
export interface Finding {
  status: 'ok' | 'no_data' | 'error'
  /** 0 (no risk) to 1 (high risk); null when there is no data. */
  risk: number | null
  /** How sure the validator is of `risk`, 0 to 1. */
  confidence: number
  title: string
  detail: string
  /** The target is on an official alert or phishing list: forces a high score. */
  critical?: boolean
  /** Worth showing only when it found something, such as a store being verified: the app hides it otherwise. */
  quiet?: boolean
  /** A pointer to an official place to look further, not a check: never scored, shown with an "i". */
  info?: boolean
  /** Official pages the person can open to check or report, such as a government lookup. */
  links?: { label: string; url: string }[]
}

export interface Signal extends Finding {
  validatorId: string
  pack: string
}

export interface Validator {
  id: string
  run(ctx: CheckContext): Promise<Finding>
}

export interface Brand {
  name: string
  /** Lowercase ASCII names to look for, without spaces. */
  keywords: string[]
  /** Registrable domains the brand really uses. */
  domains: string[]
  /** Real sites that share the name, or restricted suffixes such as gob.mx, that are not imitations. */
  allow?: string[]
  /** Ordinary words that look like a typo of a keyword. */
  ignore?: string[]
  /** Match only the exact name or disguised letters, never typos: for names close to common words. */
  exact?: boolean
}

export interface Flag {
  stripes: string[]
  emblem?: string
}

/** Domains a brand uses in one country. Matching stays with the brand's own list. */
export interface OfficialDomains {
  name: string
  domains: string[]
  /** Country sections of a global site, as host and path without www: samsung.com/mx. */
  urls?: string[]
}

/** A store whose owner proved they control its domain. */
export interface VerifiedStore {
  name: string
  domains: string[]
  /** YYYY-MM-DD of the last ownership check. */
  verified_on: string
  proof: 'dns' | 'file'
}

export interface ManifestValidator {
  id: string
  /** Short name shown while the check runs. */
  label: LocalText
  inputs: InputType[]
  /** The most this validator alone can add to the score, 0 to 1. */
  weight: number
  /** For slower sources, such as an AI model. Defaults to the engine's. */
  timeout_ms?: number
}

export interface Manifest {
  pack_id: string
  name: LocalText
  version: string
  locale: string
  status: 'complete' | 'in_progress' | 'beta'
  /** Runs on every check, whatever packs the user picks. */
  always?: boolean
  detect?: { tlds?: string[]; phone_prefix?: string[]; currency?: string[] }
  validators: ManifestValidator[]
  /** Paths inside the pack folder. */
  brands?: string
  after_fraud?: string
  ai_hints?: string
  verified_stores?: string
  /** The country's flag as vertical stripes, with an optional emblem in the middle. */
  flag?: Flag
  /** A global brand's domains in this country, such as samsung.com.mx. */
  official_domains?: string
}

/** One thing to do after falling for a scam. */
export interface Resource {
  title: LocalText
  detail: LocalText
  url?: string
  /** A number to call, as people write it: 55 5242 5100 ext. 5086. */
  phone?: string
}

export interface Pack {
  manifest: Manifest
  validators: (ManifestValidator & { run: Validator['run'] })[]
  brands: Brand[]
  afterFraud: Resource[]
  aiHints: string[]
  verifiedStores: VerifiedStore[]
  officialDomains: OfficialDomains[]
}

export type Level = 'low' | 'caution' | 'high' | 'inconclusive'

export interface PendingCheck {
  id: string
  pack: string
  label: string
}

/** What GET /api/packs answers for each pack. */
export interface PackInfo {
  id: string
  name: LocalText
  version: string
  status: Manifest['status']
  always: boolean
  validators: { id: string; label: LocalText }[]
  brands: string[]
  verifiedStores: string[]
  /** The brands' official sites in this country, such as "Samsung: samsung.com.mx, samsung.com/mx". */
  officialSites: string[]
  flag?: Flag
  /** Official sites where a scam can be reported. */
  links: { title: LocalText; url: string }[]
}

/** One line of the POST /api/check stream. */
export type CheckEvent =
  | { event: 'start'; checks: PendingCheck[] }
  | { event: 'signal'; signal: Signal }
  | { event: 'result'; result: CheckResult }

export interface CheckResult {
  input: string
  inputType: InputType
  packs: string[]
  suggestedPacks: string[]
  score: number
  level: Level
  scoreGlobalOnly: number
  headline: string
  signals: Signal[]
  afterFraud: { title: string; detail: string; url?: string; phone?: string }[]
  /** True when at least one validator failed or timed out. */
  degraded: boolean
  /**
   * What a signed-in person can report: a site's domain, or one page, profile or listing on a
   * social network; null when it cannot be told apart from others (a share link, a shortener).
   */
  reportable: { target: string; kind: 'social' | 'site' } | null
  /** The link that was checked, without its query or fragment, which can carry personal data. */
  link: string | null
  /** Country radars that could add this site to their list: only for a clean result of a site they do not list. */
  proposable: string[]
}
