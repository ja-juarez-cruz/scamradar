// Checks sign-in, history and reports against the LOCAL stack only. It creates two test
// users; delete them afterwards with the command it prints.
//   CHECK_LOGIN_PASSWORD="$(openssl rand -base64 18)" AMPLIFY_BACKEND_URL=http://localhost:3001 \
//   AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local node scripts/check-history.mjs
import { createClient, createClientFromEnv } from '@aws-amplifygen3/backend-client-js'

const url = process.env.AMPLIFY_BACKEND_URL ?? ''
if (!/^http:\/\/(localhost|127\.0\.0\.1)/.test(url)) throw new Error('Run this only against the local stack.')
const mail = process.env.MAILPIT_URL ?? 'http://localhost:8025'
const password = process.env.CHECK_LOGIN_PASSWORD
if (!password) throw new Error('Set CHECK_LOGIN_PASSWORD to a throwaway password.')
const pause = (ms) => new Promise((done) => setTimeout(done, ms))
const emails = []

async function verificationLink(email) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const found = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}`)).json()
    const id = found.messages?.[0]?.ID
    if (id) {
      const message = await (await fetch(`${mail}/api/v1/message/${id}`)).json()
      const link = `${message.Text} ${message.HTML}`.match(/https?:\/\/[^\s"'<>]*verify[^\s"'<>]*/i)?.[0]
      if (link) return link.replaceAll('&amp;', '&')
    }
    await pause(500)
  }
  throw new Error(`No verification email for ${email}`)
}

async function user(tag) {
  const backend = createClientFromEnv()
  const email = `check-${tag}-${Date.now()}@example.com`
  emails.push(email)
  const signUp = await backend.auth.signUp.email({ email, password, name: tag })
  if (signUp.error) throw new Error(`sign-up: ${signUp.error.code} ${signUp.error.message}`)
  const early = await backend.auth.signIn.email({ email, password })
  const refusedUnverified = early.error?.code === 'EMAIL_NOT_VERIFIED'
  const opened = await fetch(await verificationLink(email), { redirect: 'manual' })
  const signIn = await backend.auth.signIn.email({ email, password })
  if (signIn.error) throw new Error(`sign-in after verifying (${opened.status}): ${signIn.error.code} ${signIn.error.message}`)
  return { backend, refusedUnverified }
}

const results = {}
const a = await user('a')
const b = await user('b')
results.unverified_refused = a.refusedUnverified && b.refusedUnverified
const anon = createClientFromEnv()
const server = createClient(url, { awsCredentialsProvider: async () => ({ accessKeyId: 'local', secretAccessKey: 'local' }) })
const domain = `check-${Date.now()}.example.com`
try {
  const saved = await a.backend.from('checks').insert({ input_type: 'url', subject: 'https://animal1.com.mx/', level: 'high', score: 72, packs: ['global', 'mx'] }).select('id')
  results.save = saved.error ? `${saved.error.code} ${saved.error.message}` : 'ok'
  const message = await a.backend.from('checks').insert({ input_type: 'text', subject: 'texto privado', level: 'low', score: 0 })
  results.message_text_refused = Boolean(message.error)
  results.a_sees = (await a.backend.from('checks').select('id')).data?.length
  results.b_sees = (await b.backend.from('checks').select('id')).data?.length
  results.anon_sees = (await anon.from('checks').select('id')).data?.length ?? 0
  await b.backend.from('checks').delete().gt('id', 0)
  results.a_after_b_deletes = (await a.backend.from('checks').select('id')).data?.length

  for (const who of [a, b]) {
    const reported = await who.backend.from('reports').insert({ domain })
    if (reported.error) throw new Error(`report: ${reported.error.code} ${reported.error.message}`)
  }
  results.second_report_same_person = (await a.backend.from('reports').insert({ domain })).error?.code
  results.b_sees_reports = (await b.backend.from('reports').select('domain')).data?.length
  results.user_count_refused = Boolean((await a.backend.rpc('report_count', { target: domain })).error)
  const count = await server.rpc('report_count', { target: domain })
  results.server_count = count.error ? `${count.error.code} ${count.error.message}` : count.data
} finally {
  await a.backend.from('checks').delete().gt('id', 0)
  for (const who of [a, b]) await who.backend.from('reports').delete().eq('domain', domain)
}
const ok = results.unverified_refused && results.save === 'ok' && results.message_text_refused && results.a_sees === 1 && results.b_sees === 0 &&
  results.anon_sees === 0 && results.a_after_b_deletes === 1 && results.second_report_same_person === 'WRITE_CONFLICT' &&
  results.b_sees_reports === 1 && results.user_count_refused && results.server_count === 2
console.log(results, ok ? 'OK' : 'FAIL')
console.log('Delete the test users with:')
for (const email of emails) console.log(`  aws amplifygen3 local backend user delete --email ${email} --yes`)
process.exitCode = ok ? 0 : 1
