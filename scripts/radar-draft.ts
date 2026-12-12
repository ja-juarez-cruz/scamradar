// Reviews the radar proposals for one country and adds what you accept to its radar.
// It asks before every change, and writes only files under server/packs/<country>/.
//   npm run radar-draft -- MX --env preview --profile jajc-dev --region us-east-1
//   npm run radar-draft -- MX --file propuestas.json     (rows saved from db query --output json)
//   add --dry-run to see the review without changing anything.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import type { Brand, Manifest, OfficialDomains, Resource } from '../server/engine/types.ts'
import { applyChanges, reviewProposals, type Change, type PackData, type Texts } from '../server/lib/radar-review.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    env: { type: 'string', default: 'preview' },
    profile: { type: 'string' },
    region: { type: 'string' },
    file: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
  },
})
const country = (positionals[0] ?? '').toUpperCase()
if (!/^[A-Z]{2}$/.test(country)) {
  console.error('Uso: npm run radar-draft -- <país, como MX> [--env preview] [--profile <perfil>] [--region <región>] [--file propuestas.json] [--dry-run]')
  process.exit(1)
}
const id = country.toLowerCase()
const folder = `server/packs/${id}`
const names = { es: new Intl.DisplayNames(['es'], { type: 'region' }).of(country) ?? country, en: new Intl.DisplayNames(['en'], { type: 'region' }).of(country) ?? country }

// The proposals: from a saved file, or straight from the environment's database (read only).
function loadRows(): unknown[] {
  if (values.file) return JSON.parse(readFileSync(values.file, 'utf8'))
  const sql = `select country, brands, report_to, contacts, scams from public.radar_proposals where country = '${country}' order by created_at`
  const args = ['amplifygen3', 'db', 'query', sql, '--env', values.env!, '--output', 'json']
  if (values.profile) args.push('--profile', values.profile)
  if (values.region) args.push('--region', values.region)
  return JSON.parse(execFileSync('aws', args, { encoding: 'utf8' }))
}

const readJson = <T>(path: string, fallback: T): T => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback)
const manifest = readJson<Manifest | null>(`${folder}/manifest.json`, null)
const paths = {
  brands: `${folder}/${manifest?.brands ?? `data/${id}_brands.json`}`,
  officialDomains: `${folder}/${manifest?.official_domains ?? `data/${id}_official_domains.json`}`,
  resources: `${folder}/${manifest?.after_fraud ?? `data/${id}_resources.json`}`,
}
const pack: PackData = {
  brands: readJson<Brand[]>(paths.brands, []),
  officialDomains: readJson<OfficialDomains[]>(paths.officialDomains, []),
  resources: readJson<Resource[]>(paths.resources, []),
}
const globalBrands = readJson<Brand[]>('server/packs/global/data/brands.json', [])

const rows = loadRows() as Parameters<typeof reviewProposals>[0]
const review = reviewProposals(rows, country, pack, globalBrands)
const people = (count: number) => (count === 1 ? '1 persona' : `${count} personas`)

console.log(`\nPropuestas para ${names.es}: ${people(review.people)}. ${manifest ? `El radar ya existe en ${folder}.` : 'Todavía no tiene radar: se crea uno nuevo en ' + folder + '.'}\n`)
if (review.known.length) console.log(`Ya están en el radar (${review.known.length}): ${review.known.join(', ')}\n`)
if (review.notes.length) console.log(`Notas de las propuestas, para leer (no se agregan solas):\n${review.notes.map((note) => `  - ${note}`).join('\n')}\n`)
if (review.changes.length === 0) {
  console.log('No hay nada nuevo que agregar.')
  process.exit(0)
}

const describe = (change: Change): string => {
  const by = `(${people(change.votes)})`
  if (change.type === 'country_site') return `${change.globalBrand} ya es una marca global. Agregar ${change.domain} como su sitio oficial en ${names.es} ${by}\n    Revisa que sea el sitio real: https://${change.domain}`
  if (change.type === 'brand') return `Agregar la marca "${change.name}" con su sitio ${change.domain} ${by}\n    Revisa que sea el sitio real: https://${change.domain}`
  if (change.type === 'report_site') return `Agregar "${change.name}" a "Qué hacer si ya pagaste", con su sitio ${change.url} ${by}`
  return `Agregar "${change.name}" a "Qué hacer si ya pagaste", con su ${change.kind === 'phone' ? 'teléfono' : 'correo'} ${change.value} ${by}`
}

console.log(`Por revisar (${review.changes.length}):`)
review.changes.forEach((change, index) => console.log(`  ${index + 1}. ${describe(change).split('\n')[0]}`))
if (values['dry-run']) {
  console.log('\n--dry-run: no se cambió nada.')
  process.exit(0)
}

// Answers queue up as lines arrive, so typed and piped answers both work; with no more input, the answer is empty.
const lines = createInterface({ input: process.stdin })
const queued: string[] = []
const waiting: ((line: string) => void)[] = []
let ended = false
lines.on('line', (line) => (waiting.length ? waiting.shift()!(line) : queued.push(line)))
lines.on('close', () => {
  ended = true
  waiting.splice(0).forEach((resolve) => resolve(''))
})
const answer = (question: string) => {
  process.stdout.write(question)
  if (queued.length) return Promise.resolve(queued.shift()!)
  if (ended) return Promise.resolve('')
  return new Promise<string>((resolve) => waiting.push(resolve))
}
const yes = async (question: string) => /^(s|si|sí|y|yes)$/i.test((await answer(question)).trim())
const textOr = async (question: string, fallback: string) => (await answer(`${question} [${fallback}]: `)).trim() || fallback

const accepted: { change: Change; texts?: Texts }[] = []
for (const [index, change] of review.changes.entries()) {
  console.log(`\n${index + 1}/${review.changes.length}. ${describe(change)}`)
  if (!(await yes('    ¿Aceptar? (s/N): '))) continue
  if (change.type === 'brand') change.name = await textOr('    Nombre de la marca', change.name)
  let texts: Texts | undefined
  if (change.type === 'report_site' || change.type === 'contact') {
    const call = change.type === 'contact' && change.kind === 'phone'
    texts = {
      title: { es: await textOr('    Título en español', change.name), en: await textOr('    Título en inglés', change.name) },
      detail: {
        es: await textOr('    Explicación en español', call ? `Llama al ${change.value}.` : change.type === 'contact' ? `Escribe a ${change.value}.` : 'Su sitio oficial.'),
        en: await textOr('    Explicación en inglés', call ? `Call ${change.value}.` : change.type === 'contact' ? `Write to ${change.value}.` : 'Its official site.'),
      },
    }
  }
  accepted.push({ change, texts })
}
lines.close()
if (accepted.length === 0) {
  console.log('\nNo aceptaste ningún cambio: no se modificó nada.')
  process.exit(0)
}

// One object per line, as the radars' data files are written. Lines of entries that did not
// change are kept as they were, so the diff shows only what you accepted.
const lineFor = (item: unknown) => JSON.stringify(item, null, 1).replace(/\n\s*/g, ' ').replace(/\[ /g, '[').replace(/ \]/g, ']').replace(/^\{ ?/, '{ ').replace(/ ?\}$/, ' }')
function writeLines(path: string, before: unknown[], after: unknown[]) {
  const old = existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((line) => line.trim().startsWith('{')) : []
  const reuse = old.length === before.length
  const lines = after.map((item, index) =>
    reuse && index < before.length && JSON.stringify(before[index]) === JSON.stringify(item) ? old[index].replace(/,\s*$/, '').trim() : lineFor(item))
  writeFileSync(path, `[\n${lines.map((line) => `  ${line}`).join(',\n')}\n]\n`)
}
const next = applyChanges(pack, accepted)

if (!manifest) {
  mkdirSync(`${folder}/data`, { recursive: true })
  mkdirSync(`${folder}/validators`, { recursive: true })
  const draft: Manifest = {
    pack_id: id, name: names, version: '0.1.0', locale: `es-${country}`, status: 'beta',
    detect: { tlds: [`.${id}`] },
    validators: [{ id: `${id}.brand_typosquat`, label: { es: `Marcas imitadas de ${names.es}`, en: `Imitated brands from ${names.en}` }, inputs: ['url'], weight: 0.8 }],
    brands: `data/${id}_brands.json`, after_fraud: `data/${id}_resources.json`, official_domains: `data/${id}_official_domains.json`,
  }
  writeFileSync(`${folder}/manifest.json`, `${JSON.stringify(draft, null, 2)}\n`)
  writeFileSync(`${folder}/validators/brand_typosquat.ts`, `import type { OfficialDomains } from '../../../engine/types.ts'
import { createBrandValidator } from '../../../lib/brands.ts'
import brands from '../data/${id}_brands.json'
import sites from '../data/${id}_official_domains.json'

export default createBrandValidator('${id}.brand_typosquat', brands, {
  sites: sites as OfficialDomains[],
  country: { es: '${names.es}', en: '${names.en}' },
})
`)
}
writeLines(paths.brands, pack.brands, next.brands)
writeLines(paths.officialDomains, pack.officialDomains, next.officialDomains)
writeFileSync(paths.resources, `${JSON.stringify(next.resources, null, 2)}\n`)

console.log(`\nListo: ${accepted.length} cambio(s) en ${folder}.`)
console.log('Siguiente:')
console.log('  git diff            # revisa exactamente qué cambió')
console.log('  npm test            # las pruebas deben pasar')
console.log(`  npm run build && aws amplifygen3 deploy --env ${values.env}`)
if (!manifest) console.log(`Radar nuevo: revisa ${folder}/manifest.json (bandera, prefijo telefónico, moneda) y agrega sus pruebas.`)
