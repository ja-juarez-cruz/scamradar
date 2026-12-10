export type InputType = 'url' | 'phone' | 'text' | 'image' | 'rfc' | 'app'
export type Locale = 'es' | 'en'

/** What the engine hands to every validator. */
export interface CheckContext {
  input: string
  /** What the user pasted. A `text` can also carry a `url` found inside it. */
  type: InputType
  url?: URL
  locale: Locale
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
}

export interface ManifestValidator {
  id: string
  inputs: InputType[]
  /** The most this validator alone can add to the score, 0 to 1. */
  weight: number
}

export interface Manifest {
  pack_id: string
  name: string
  version: string
  locale: string
  status: 'complete' | 'in_progress' | 'beta'
  /** Runs on every check, whatever packs the user picks. */
  always?: boolean
  detect?: { tlds?: string[]; phone_prefix?: string[]; currency?: string[] }
  validators: ManifestValidator[]
  /** Path inside the pack folder. */
  brands?: string
}

export interface Pack {
  manifest: Manifest
  validators: (ManifestValidator & { run: Validator['run'] })[]
  brands: Brand[]
}

export type Level = 'low' | 'caution' | 'high' | 'inconclusive'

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
  /** True when at least one validator failed or timed out. */
  degraded: boolean
}
