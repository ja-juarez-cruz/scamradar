export interface Site {
  name: string
  url: string
}

/** "falabella.com.co" becomes "https://falabella.com.co/"; anything that is not https stays invalid. */
export function siteUrl(written: string): string | null {
  const trimmed = written.trim()
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  if (!URL.canParse(withScheme)) return null
  const url = new URL(withScheme)
  const labels = url.hostname.split('.')
  const looksPublic = labels.length >= 2 && /^[a-z]{2,}$|^xn--/.test(labels.at(-1) ?? '') && !url.port
  return url.protocol === 'https:' && looksPublic && !url.username && withScheme.length <= 300 ? url.href : null
}

// Second-level labels that are part of a country suffix, as in falabella.com.co or bbc.co.uk.
const SECOND_LEVEL = new Set(['com', 'co', 'org', 'net', 'gob', 'gov', 'edu', 'ac', 'or', 'ne', 'go', 'mil', 'nom'])

/** A readable name from the address: https://www.mercado-libre.com.mx becomes "Mercado Libre". */
export function nameFromUrl(url: string): string {
  const labels = new URL(url).hostname.replace(/^www\d?\./, '').split('.')
  const country = labels.length >= 3 && labels.at(-1)!.length === 2 && SECOND_LEVEL.has(labels.at(-2)!)
  const label = labels.at(country ? -3 : -2) ?? labels[0]
  // Short names are usually acronyms: sat.gob.mx is "SAT", bbva.mx is "BBVA".
  if (label.length <= 4 && !label.includes('-')) return label.toUpperCase()
  return label.split('-').filter(Boolean).map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

export interface Contact {
  name: string
  kind: 'phone' | 'email'
  value: string
}

export type Section = 'brands' | 'report' | 'notes'

/** What a pasted text or uploaded file says, sorted into the parts of a radar proposal. */
export interface ParsedProposal {
  brands: Site[]
  reportSites: Site[]
  contacts: Contact[]
  notes: string[]
  /** Sites the text itself calls fake: never proposed as official. */
  flagged: string[]
  /** Lines with nothing to keep. */
  ignored: string[]
}

// Words that say a line is about reporting a scam, or that a site is a fake.
const REPORT_WORDS = /denunci|report|queja|reclam|polic|fiscal|condusef|profeco|guardia nacional|emergencia|estafaron|v[ií]ctima|autoridad|cibern|complain|police|victim|\b(088|089|911)\b/i
const FAKE_WORDS = /\b(fals[oa]s?|fake|clon(ad[oa]s?|es?)?|pirata|phishing|scam|no es (la )?oficial|not official)\b/i
const HEADERS: [Section, RegExp][] = [
  ['report', /denunci|report|queja|autoridad|ya te estafaron|si te estafaron|ayuda|complain|emergenc/i],
  ['notes', /estafa|fraude|modalidad|nota|cuidado|scam|consejo|tip/i],
  ['brands', /marca|tienda|banco|empresa|sitio|brand|store|bank|compan|comercio/i],
]
const NOISE = /^(hola|hi|hello|saludos|gracias|thanks|enviado desde|sent from)\b|jaja|haha|perd[oó]n/i
const BULLET = /^\s*(?:[-*•·▪►✓✔]|\d{1,3}[.)])\s+/
const EDGES = /^[\s,;:|–—\-=>→.…()[\]"'!¡?¿]+|[\s,;:|–—\-=>→.…()[\]"'!¡?¿]+$/g
const FILLER = /^(llama|llamar|marca|marcar|al|a|el|la|los|las|tel|tel[eé]fono|whatsapp|correo|email|mail|e-mail|y|o|de|del|su|es|en|n[uú]mero|ext|call|or|and|at|phone)$/i
const EMAIL = /[^\s@,;()<>"']+@[^\s@,;()<>"']+\.[a-z]{2,}/gi
// Long numbers in any common format, with an optional extension; short codes only where the line is about reporting.
const PHONE = /(?<![\w@./])\+?\d[\d\s().-]{5,}\d(?:\s*(?:ext\.?|extensi[oó]n)\s*\d{1,6})?(?![\w@])/gi
const SHORT_CODE = /(?<![\w.])(?:0\d\d|911)(?![\w.])/g

/** The cells of one CSV row, with quoted cells ("Banco, S.A.") and doubled quotes. */
export function csvCells(row: string, delimiter: string): string[] {
  const cells: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < row.length; index++) {
    const char = row[index]
    if (quoted && char === '"' && row[index + 1] === '"') {
      cell += '"'
      index++
    } else if (char === '"') quoted = !quoted
    else if (char === delimiter && !quoted) {
      cells.push(cell.trim())
      cell = ''
    } else cell += char
  }
  return [...cells, cell.trim()]
}

const KINDS: [Section, RegExp][] = [
  ['brands', /^(marcas?|brands?|tiendas?|stores?)$/i],
  ['report', /^(denuncias?|denunciar|reports?|report to|autoridad(es)?)$/i],
  ['notes', /^(estafas?|scams?|notas?|notes?)$/i],
]
const HEADINGS: Record<Section, string> = { brands: '# Marcas', report: '# Dónde denunciar', notes: '# Estafas comunes' }

/**
 * A table from the CSV template, as Excel or Google Sheets save it (comma or semicolon), becomes
 * the sections the reader knows. Its first column says what each row is. Anything else passes through.
 */
function fromTable(text: string): string {
  const rows = text.split(/\r?\n/).filter((row) => row.trim())
  const header = rows[0] ?? ''
  const delimiter = (header.match(/;/g)?.length ?? 0) > (header.match(/,/g)?.length ?? 0) ? ';' : ','
  if (!/^"?(tipo|type)"?$/i.test(csvCells(header, delimiter)[0] ?? '')) return text
  const lines: string[] = []
  let last: Section | null = null
  for (const row of rows.slice(1)) {
    const [kind = '', ...rest] = csvCells(row, delimiter)
    const section = KINDS.find(([, pattern]) => pattern.test(kind.trim()))?.[0]
    const filled = rest.filter(Boolean)
    if (!section || filled.length === 0) continue
    if (section !== last) lines.push('', HEADINGS[section])
    last = section
    // Commas inside a cell would split it again: a name like "Banco, S.A." keeps its words.
    lines.push(section === 'notes' ? filled.join(' ') : filled.map((cell) => cell.replaceAll(',', ' ')).join(', '))
  }
  return lines.join('\n')
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').replace(EDGES, '').trim()

/** A name people wrote: a few words, filler trimmed from its ends ("llama a CONDUSEF al"), first letter capitalized. */
function nameFrom(text: string): string {
  const words = tidy(text).split(' ').filter(Boolean)
  // "El Palacio de Hierro" keeps its capitalized article; "llama a la CONDUSEF" loses it.
  const isFiller = (word: string) => {
    const bare = word.replace(EDGES, '')
    return FILLER.test(bare) && !(/^(el|la|los|las|the)$/i.test(bare) && bare !== bare.toLowerCase())
  }
  while (words.length && isFiller(words[0])) words.shift()
  while (words.length && isFiller(words.at(-1)!)) words.pop()
  if (words.length === 0 || words.length > 4) return ''
  const name = tidy(words.join(' '))
  return name.charAt(0).toUpperCase() + name.slice(1)
}

const clip = (text: string, max: number) => [...text].slice(0, max).join('')

/** A phone as the database keeps it: spaces normalized and the extension written "ext. N". */
function cleanPhone(written: string): string | null {
  const [number, extension] = written.split(/\s*(?:ext\.?|extensi[oó]n)\s*/i)
  const digits = number.replace(/\D/g, '')
  if (digits.length !== 3 && (digits.length < 7 || digits.length > 15)) return null
  const tidyNumber = number.trim().replace(/\s+/g, ' ')
  return extension ? `${tidyNumber} ext. ${extension.replace(/\D/g, '')}` : tidyNumber
}

/** Official sites drop their query and fragment, which often carry tracking codes. */
function officialUrl(token: string): string | null {
  const bare = token.replace(/^[<("'[]+|[>)"'\],.!?;:]+$/g, '').replace(/^http:\/\//i, 'https://')
  const url = bare.includes('.') ? siteUrl(bare) : null
  if (!url) return null
  const parsed = new URL(url)
  return `${parsed.origin}${parsed.pathname}`
}

function headerOf(line: string): Section | null {
  const text = line.replace(/^#+\s*/, '')
  const words = text.split(/\s+/).filter(Boolean)
  const marked = line.startsWith('#') || /:\s*$/.test(line) || (/\p{L}/u.test(text) && text === text.toUpperCase()) || words.length <= 3
  if (!marked || words.length > 6) return null
  return HEADERS.find(([, pattern]) => pattern.test(text))?.[0] ?? null
}

/**
 * Reads what a person pastes or uploads, tidy or not. Headings ("# Marcas", "bancos:", "SI YA TE
 * ESTAFARON:") set where the next lines go; without one, words in the line decide. Sites named
 * as fake are set apart. A line of dashes ends a section.
 */
export function parseProposal(input: string): ParsedProposal {
  const text = fromTable(input.replace(/^\uFEFF/, ''))
  const out: ParsedProposal = { brands: [], reportSites: [], contacts: [], notes: [], flagged: [], ignored: [] }
  const hosts = new Set<string>()
  const values = new Set<string>()
  const addSite = (list: Site[], name: string, url: string) => {
    const host = new URL(url).hostname.replace(/^www\./, '')
    if (hosts.has(host)) return
    hosts.add(host)
    list.push({ name: (name || nameFromUrl(url)).slice(0, 80), url })
  }
  const addContact = (name: string, kind: Contact['kind'], value: string) => {
    const key = value.replace(/\D/g, '') || value.toLowerCase()
    if (values.has(key)) return
    values.add(key)
    out.contacts.push({ name: (name || (kind === 'phone' ? 'Teléfono' : 'Correo')).slice(0, 80), kind, value })
  }

  let section: Section | null = null
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(BULLET, '').trim()
    if (!line) continue
    if (/^[-=_*~]{3,}$/.test(line)) {
      section = null
      continue
    }
    const header = headerOf(line)
    if (header && !line.includes('.') && !/\d{3}/.test(line)) {
      section = header
      continue
    }
    // Any other line that starts with # is a comment, like the template's instructions.
    if (line.startsWith('#')) continue
    if (section === 'notes') {
      out.notes.push(clip(line.replace(/\s+/g, ' '), 300))
      continue
    }

    const reporting = section === 'report' || REPORT_WORDS.test(line)
    // Emails first, so their domains are not read as sites.
    const emails = [...line.matchAll(EMAIL)].map((match) => ({ value: match[0].toLowerCase(), index: match.index ?? 0, length: match[0].length }))
    // Blanked out with spaces of the same length, so positions still match the line.
    const rest = line.replace(EMAIL, (email) => ' '.repeat(email.length))
    const phones = [...rest.matchAll(PHONE), ...(reporting ? rest.matchAll(SHORT_CODE) : [])].flatMap((match) => {
      const value = cleanPhone(match[0])
      return value ? [{ value, index: match.index ?? 0, length: match[0].length }] : []
    }).sort((a, b) => a.index - b.index)

    const tokens = rest.split(/\s+/).filter(Boolean)
    const links = tokens.flatMap((token, index) => {
      const url = officialUrl(token)
      if (!url) return []
      const around = [...tokens.slice(Math.max(0, index - 2), index), ...tokens.slice(index + 1, index + 5)].join(' ')
      return [{ token, url, fake: FAKE_WORDS.test(around) }]
    })
    for (const { url } of links.filter(({ fake }) => fake)) out.flagged.push(new URL(url).hostname)
    const real = links.filter(({ fake }) => !fake)

    // The words of the line, without its sites, phones and emails, can name what it lists.
    let words = rest
    for (const { token } of links) words = words.replace(token, ' ')
    const lineName = nameFrom(words.replace(PHONE, ' ').replace(SHORT_CODE, ' '))

    // A brand's line can name a fake site or a scammer's number: only reporting lines keep numbers.
    const toReport = section === 'report' || (section !== 'brands' && reporting)
    if (!toReport && real.length > 0) {
      real.forEach(({ url }) => addSite(out.brands, real.length === 1 ? lineName : '', url))
      continue
    }
    if (toReport && (real.length > 0 || phones.length > 0 || emails.length > 0)) {
      real.forEach(({ url }) => addSite(out.reportSites, real.length === 1 ? lineName : '', url))
      // Each number takes its name from the words just before it: "emergencias 911 y denuncia anónima 089".
      let from = 0
      const marks = [...phones.map((phone) => ({ ...phone, kind: 'phone' as const })), ...emails.map((email) => ({ ...email, kind: 'email' as const }))].sort((x, y) => x.index - y.index)
      for (const mark of marks) {
        const before = nameFrom(rest.slice(from, mark.index).replace(/\S+\.\S+/g, ' '))
        addContact(before || lineName || (real[0] ? nameFromUrl(real[0].url) : ''), mark.kind, mark.value)
        from = mark.index + mark.length
      }
      continue
    }
    const plain = line.replace(/\s+/g, ' ')
    if (!NOISE.test(plain) && plain.split(' ').length >= 4) out.notes.push(clip(plain, 300))
    else out.ignored.push(clip(tidy(plain), 80))
  }
  return out
}

/** A store's domain, however it was typed: https://www.MiTienda.com.mx/ofertas gives mitienda.com.mx. */
export function domainOf(input: string): string | null {
  const text = input.trim().toLowerCase()
  if (!text) return null
  try {
    const host = new URL(text.includes('://') ? text : `https://${text}`).hostname.replace(/^www\./, '')
    return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) && host.length <= 253 ? host : null
  } catch {
    return null
  }
}
