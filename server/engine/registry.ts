import type { Brand, Manifest, OfficialDomains, Pack, Resource, Validator, VerifiedStore } from './types.ts'

type Files<T> = Record<string, T>

/** Joins manifests, validators and data by folder. Throws on a broken pack, so it never ships. */
export function buildRegistry(
  manifests: Files<Manifest>,
  validators: Files<Validator>,
  data: Files<unknown>,
): Map<string, Pack> {
  const packs = new Map<string, Pack>()

  for (const [path, manifest] of Object.entries(manifests)) {
    const folder = path.slice(0, path.lastIndexOf('/') + 1)
    const id = manifest.pack_id
    if (!folder.endsWith(`/${id}/`)) throw new Error(`Pack "${id}" must live in a folder named "${id}"`)

    const own = Object.entries(validators)
      .filter(([file]) => file.startsWith(folder))
      .map(([, validator]) => validator)

    const declared = manifest.validators.map((entry) => {
      const found = own.find((validator) => validator.id === entry.id)
      if (!found) throw new Error(`Pack "${id}" declares "${entry.id}" but has no validator with that id`)
      if (!(entry.weight > 0 && entry.weight <= 1)) throw new Error(`"${entry.id}" needs a weight in (0, 1]`)
      return { ...entry, run: found.run }
    })

    const list = (file?: string): unknown[] => {
      const content = file ? data[folder + file] : []
      if (!Array.isArray(content)) throw new Error(`Pack "${id}" points to a missing file: ${file}`)
      return content
    }
    packs.set(id, {
      manifest,
      validators: declared,
      brands: list(manifest.brands) as Brand[],
      afterFraud: list(manifest.after_fraud) as Resource[],
      aiHints: list(manifest.ai_hints) as string[],
      verifiedStores: list(manifest.verified_stores) as VerifiedStore[],
      officialDomains: list(manifest.official_domains) as OfficialDomains[],
    })
  }
  return packs
}

/**
 * Leaves out the packs named in a comma-separated list, such as DISABLED_PACKS=mx, without
 * deleting their folders: switching one back on is unsetting the variable and deploying.
 * Packs that always run cannot be switched off.
 */
export function withoutDisabled(packs: Map<string, Pack>, disabled = ''): Map<string, Pack> {
  const off = new Set(disabled.split(',').map((id) => id.trim().toLowerCase()).filter(Boolean))
  return new Map([...packs].filter(([id, pack]) => pack.manifest.always || !off.has(id)))
}

// Vite resolves these at build time: adding a country is adding a folder.
export const registry = withoutDisabled(buildRegistry(
  import.meta.glob<Manifest>('../packs/*/manifest.json', { eager: true, import: 'default' }),
  import.meta.glob<Validator>('../packs/*/validators/*.ts', { eager: true, import: 'default' }),
  import.meta.glob<unknown>('../packs/*/data/*.json', { eager: true, import: 'default' }),
), process.env.DISABLED_PACKS)
