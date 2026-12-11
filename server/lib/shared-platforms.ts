import { parse } from 'tldts'

/** Sites where anyone can publish: the domain says nothing about who is behind the link. */
const PLATFORMS = new Set([
  'facebook.com', 'fb.com', 'fb.me', 'instagram.com', 'tiktok.com', 'x.com', 'twitter.com', 'youtube.com', 'youtu.be',
  'whatsapp.com', 'wa.me', 't.me', 'telegram.me', 'google.com', 'forms.gle', 'goo.gl',
  'bit.ly', 'tinyurl.com', 't.co', 'cutt.ly', 'is.gd', 'rebrand.ly', 'linktr.ee',
])

/** A site such as facebook.com itself, where one path is one person's page. */
export function isOpenPlatform(hostname: string): boolean {
  const host = parse(hostname, { allowPrivateDomains: true })
  return host.isPrivate !== true && host.domain !== null && PLATFORMS.has(host.domain)
}

export function isSharedPlatform(hostname: string): boolean {
  const host = parse(hostname, { allowPrivateDomains: true })
  // isPrivate: hosting such as my-shop.vercel.app, where the owner of vercel.app is not the seller.
  return host.isPrivate === true || (host.domain !== null && PLATFORMS.has(host.domain))
}

/**
 * What one report is about. On hosting such as my-shop.vercel.app it is that one site; on a
 * social network or a link shortener nothing is, since a report would count against everyone there.
 */
export function reportTarget(hostname: string): string | null {
  if (isOpenPlatform(hostname)) return null
  const host = parse(hostname, { allowPrivateDomains: true })
  if (host.isIp || !host.domain) return null
  return (host.isPrivate ? host.hostname : host.domain)?.toLowerCase() ?? null
}
