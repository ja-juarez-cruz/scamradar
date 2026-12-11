// Verifies that an online store controls its domain, then adds it to a radar.
//   npm run verify-store -- code  animall.com.mx
//   npm run verify-store -- check animall.com.mx <code> --name "Animall" [--radar mx] [--add]
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import type { VerifiedStore } from '../server/engine/types.ts'
import { FeedCache, matchFeed } from '../server/lib/phish-feed.ts'
import { findProof, newCode, PROOF_FILE, storeDomain } from '../server/lib/store-proof.ts'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { name: { type: 'string' }, radar: { type: 'string', default: 'mx' }, add: { type: 'boolean', default: false } },
})
const [command, input, code] = positionals
const fail = (message: string): never => {
  console.error(message)
  process.exit(1)
}
if (!input || (command !== 'code' && command !== 'check')) fail('Usage: npm run verify-store -- code <domain> | check <domain> <code> --name "<store>" [--radar mx] [--add]')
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
const proof = await findProof(domain, code)
console.log(proof ? `✓ Ownership proved by ${proof === 'dns' ? 'DNS TXT record' : PROOF_FILE}` : '✗ The code is not in the DNS TXT records nor in the file yet')

const site = await fetch(`https://${domain}/`, { signal: AbortSignal.timeout(10_000) }).catch(() => null)
console.log(site?.ok ? '✓ The site answers over HTTPS' : `✗ The site did not answer over HTTPS (${site?.status ?? 'no connection'})`)

const phishing = new FeedCache('https://raw.githubusercontent.com/openphish/public_feed/refs/heads/main/feed.txt')
const listed = matchFeed(await phishing.get(AbortSignal.timeout(15_000)), new URL(`https://${domain}/`))
console.log(listed ? '✗ The site is on the OpenPhish list' : '✓ Not on the OpenPhish list')

console.log('\nReview by hand before adding: contact page, privacy notice, returns policy, tax ID (RFC in Mexico).')
if (!proof || !site?.ok || listed) console.error('\nNot added.')
if (!proof || !site?.ok || listed) process.exit(1)
if (!values.add) process.exit(0)
const name = values.name ?? fail('Pass --name "<store name>" to add it.')

const file = new URL(`../server/packs/${values.radar}/data/${values.radar}_verified_stores.json`, import.meta.url)
const stores = JSON.parse(readFileSync(file, 'utf8')) as VerifiedStore[]
const entry: VerifiedStore = { name, domains: [domain], verified_on: new Date().toISOString().slice(0, 10), proof }
const next = [...stores.filter(({ domains }) => !domains.includes(domain)), entry].sort((a, b) => a.name.localeCompare(b.name))
writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`)
console.log(`\nAdded ${name} to the ${values.radar} radar. Commit and deploy to publish it.`)
