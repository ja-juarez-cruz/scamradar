// Verifies that an online store controls its domain, then adds it to a radar.
// Store owners ask from the app (#/store); review what they proved with:
//   npm run verify-store -- review --env preview --profile jajc-dev --region us-east-1
// By hand, for a store that wrote to you:
//   npm run verify-store -- code  animall.com.mx
//   npm run verify-store -- check animall.com.mx <code> --name "Animall" [--radar mx] [--add]
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { parseArgs } from 'node:util'
import type { VerifiedStore } from '../server/engine/types.ts'
import { FeedCache, matchFeed } from '../server/lib/phish-feed.ts'
import { findProof, newCode, PROOF_FILE, storeDomain } from '../server/lib/store-proof.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' }, radar: { type: 'string', default: 'mx' }, add: { type: 'boolean', default: false },
    env: { type: 'string', default: 'preview' }, profile: { type: 'string' }, region: { type: 'string' },
  },
})
const [command, input, code] = positionals
const fail = (message: string): never => {
  console.error(message)
  process.exit(1)
}

/** Adds a store to a radar's verified list, replacing an older entry for the same domain. */
function addStore(radar: string, name: string, domain: string, proof: 'dns' | 'file') {
  const file = new URL(`../server/packs/${radar}/data/${radar}_verified_stores.json`, import.meta.url)
  const stores = JSON.parse(readFileSync(file, 'utf8')) as VerifiedStore[]
  const entry: VerifiedStore = { name, domains: [domain], verified_on: new Date().toISOString().slice(0, 10), proof }
  const next = [...stores.filter(({ domains }) => !domains.includes(domain)), entry].sort((a, b) => a.name.localeCompare(b.name))
  writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`)
}

const phishing = new FeedCache('https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt')

/** Proof, HTTPS and the phishing list, printed one line each. True when all three pass. */
async function inspect(domain: string, code: string): Promise<'dns' | 'file' | null> {
  const proof = await findProof(domain, code)
  console.log(proof ? `  ✓ Es suya: el código está en ${proof === 'dns' ? 'su DNS' : PROOF_FILE}` : '  ✗ El código ya no está publicado')
  const site = await fetch(`https://${domain}/`, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
  console.log(site?.ok ? '  ✓ El sitio responde con HTTPS' : `  ✗ El sitio no respondió con HTTPS (${site?.status ?? 'sin conexión'})`)
  const listed = matchFeed(await phishing.get(AbortSignal.timeout(15_000)), new URL(`https://${domain}/`))
  console.log(listed ? '  ✗ Está en la lista de OpenPhish' : '  ✓ No está en la lista de OpenPhish')
  return proof && site?.ok && !listed ? proof : null
}

if (command === 'review') {
  const db = (sql: string, json = false) => {
    const args = ['amplifygen3', 'db', 'query', sql, '--env', values.env!]
    if (json) args.push('--output', 'json')
    if (values.profile) args.push('--profile', values.profile)
    if (values.region) args.push('--region', values.region)
    return execFileSync('aws', args, { encoding: 'utf8' })
  }
  const quote = (text: string) => `'${text.replace(/'/g, "''")}'`
  interface Claim { id: number; country: string; domain: string; name: string; contact: string; code: string; created_at: string }
  let claims: Claim[] = []
  try {
    claims = JSON.parse(db("select id, country, domain, name, contact, code, created_at from public.store_claims where status = 'proved' order by created_at", true)) as Claim[]
  } catch {
    fail(`No pudimos leer las solicitudes de ${values.env}. ¿Ya desplegaste la migración store_claims?`)
  }
  if (claims.length === 0) {
    console.log('No hay tiendas esperando revisión.')
    process.exit(0)
  }
  // Answers queue up as lines arrive, so typed and piped answers both work.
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

  console.log(`Tiendas esperando revisión: ${claims.length}`)
  let added = 0
  for (const [index, claim] of claims.entries()) {
    console.log(`\n${index + 1}/${claims.length}. ${claim.name} · ${claim.domain} · ${claim.country} · contacto: ${claim.contact}`)
    console.log(`  Revisa a mano: https://${claim.domain} (contacto, aviso de privacidad, devoluciones, registro fiscal)`)
    const proof = await inspect(claim.domain, claim.code)
    const radar = claim.country.toLowerCase()
    const choice = (await answer(proof ? '  ¿Aprobar? (s = sí, r = rechazar, Enter = dejar para después): ' : '  No pasa la revisión. ¿Rechazar? (r = rechazar, Enter = dejar para después): ')).trim().toLowerCase()
    if (proof && /^(s|si|sí|y|yes)$/.test(choice)) {
      addStore(radar, claim.name.trim(), claim.domain, proof)
      db(`update public.store_claims set status = 'verified', proof = ${quote(proof)}, checked_at = now() where id = ${Number(claim.id)}`)
      console.log(`  Aprobada: agregada a server/packs/${radar}/data/${radar}_verified_stores.json`)
      added++
    } else if (choice === 'r') {
      const note = (await answer('  Motivo, lo verá el dueño (Enter para ninguno): ')).trim().slice(0, 300)
      db(`update public.store_claims set status = 'rejected', note = ${note ? quote(note) : 'null'} where id = ${Number(claim.id)}`)
      console.log('  Rechazada.')
    } else {
      console.log('  Se queda en revisión.')
    }
  }
  lines.close()
  if (added) console.log('\nSiguiente: git diff, npm test, y despliega para que el radar las muestre.')
  process.exit(0)
}

if (!input || (command !== 'code' && command !== 'check')) fail('Usage: npm run verify-store -- review [--env preview] | code <domain> | check <domain> <code> --name "<store>" [--radar mx] [--add]')
const domain = storeDomain(input)

if (command === 'code') {
  const value = newCode()
  console.log(`Code for ${domain}:\n\n  ${value}\n`)
  console.log('Send it to the owner. They publish it in ONE of these two ways:')
  console.log(`  1. DNS: a TXT record on ${domain} with the value above.`)
  console.log(`  2. File: https://${domain}${PROOF_FILE} containing the value above.`)
  console.log(`\nThen run: npm run verify-store -- check ${domain} ${value} --name "<store name>"`)
  process.exit(0)
}

if (!code?.startsWith('scamradar-verify=')) fail('Pass the code that "code" printed.')
console.log('\nReview by hand before adding: contact page, privacy notice, returns policy, tax ID (RFC in Mexico).')
const proof = await inspect(domain, code)
if (!proof) {
  console.error('\nNot added.')
  process.exit(1)
}
if (!values.add) process.exit(0)
const name = values.name ?? fail('Pass --name "<store name>" to add it.')
addStore(values.radar!, name, domain, proof)
console.log(`\nAdded ${name} to the ${values.radar} radar. Commit and deploy to publish it.`)
