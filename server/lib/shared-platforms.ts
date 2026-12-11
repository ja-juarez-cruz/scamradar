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
