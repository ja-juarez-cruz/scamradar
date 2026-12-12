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

/** A site that one report can be about, or null on a social network, a link shortener or an IP address. */
export function siteTarget(hostname: string): string | null {
  if (isOpenPlatform(hostname)) return null
  const host = parse(hostname, { allowPrivateDomains: true })
  if (host.isIp || !host.domain) return null
  return (host.isPrivate ? host.hostname : host.domain)?.toLowerCase() ?? null
}

/** Paths on facebook.com that are Facebook's own, not a person's or a page's. */
const FACEBOOK_PATHS = new Set([
  'groups', 'events', 'watch', 'share', 'sharer', 'sharer.php', 'photo', 'photo.php', 'photos', 'story.php', 'permalink.php',
  'reel', 'reels', 'login', 'login.php', 'help', 'gaming', 'marketplace', 'hashtag', 'search', 'settings', 'messages',
  'notifications', 'friends', 'home.php', 'policies', 'privacy', 'ads', 'business', 'l.php', 'dialog', 'plugins', 'video.php',
  'stories', 'live', 'fundraisers', 'media', 'bookmarks', 'saved', 'pages', 'people', 'p', 'profile.php', 'tr', 'recover',
])
const INSTAGRAM_PATHS = new Set(['p', 'reel', 'reels', 'tv', 'explore', 'accounts', 'direct', 'about', 'developer', 'legal', 'stories', 'web', 'challenge'])

const FACEBOOK_HOSTS = new Set(['facebook.com', 'www.facebook.com', 'm.facebook.com', 'web.facebook.com', 'mbasic.facebook.com', 'touch.facebook.com', 'fb.com', 'www.fb.com'])
const INSTAGRAM_HOSTS = new Set(['instagram.com', 'www.instagram.com', 'm.instagram.com'])
const TIKTOK_HOSTS = new Set(['tiktok.com', 'www.tiktok.com', 'm.tiktok.com'])

const FACEBOOK_NAME = /^[a-z0-9.-]{3,80}$/
const FACEBOOK_ID = /^[0-9]{5,20}$/
const INSTAGRAM_NAME = /^[a-z0-9._]{1,30}$/
const TIKTOK_NAME = /^@[a-z0-9._]{2,24}$/

/**
 * The one page, profile or listing on a social network that a link points to, written the same
 * way however it was shared: "facebook.com/tienda", "facebook.com/id/1000…",
 * "facebook.com/marketplace/item/123…", "instagram.com/tienda", "tiktok.com/@tienda". Null for
 * share links and short links, which only say where they lead once opened, and the server never
 * opens the links it checks.
 */
export function socialTarget(url: URL): string | null {
  const host = url.hostname.toLowerCase()
  const parts = url.pathname.split('/').filter(Boolean).map((part) => decodeURIComponent(part).toLowerCase())
  const [first = '', second = '', third = ''] = parts
  if (FACEBOOK_HOSTS.has(host)) {
    const id = (value: string | null | undefined) => (value && FACEBOOK_ID.test(value) ? `facebook.com/id/${value}` : null)
    if (first === 'profile.php') return id(url.searchParams.get('id'))
    if (first === 'people' || first === 'pages') return id(third) ?? id(/-(\d+)$/.exec(second)?.[1])
    // The newer page links, facebook.com/p/Name-1000123/.
    if (first === 'p') return id(/-(\d+)$/.exec(second)?.[1])
    if (first === 'marketplace' && second === 'item' && FACEBOOK_ID.test(third)) return `facebook.com/marketplace/item/${third}`
    if (FACEBOOK_PATHS.has(first)) return null
    // An old page link ends in its number: facebook.com/Tienda-Ropa-123456789.
    const numbered = /^[a-z0-9.-]+-(\d{9,20})$/.exec(first)
    if (numbered) return id(numbered[1])
    return FACEBOOK_ID.test(first) ? id(first) : FACEBOOK_NAME.test(first) ? `facebook.com/${first}` : null
  }
  if (INSTAGRAM_HOSTS.has(host)) {
    const name = first === 'stories' ? second : INSTAGRAM_PATHS.has(first) ? '' : first
    return INSTAGRAM_NAME.test(name) ? `instagram.com/${name}` : null
  }
  if (TIKTOK_HOSTS.has(host)) return TIKTOK_NAME.test(first) ? `tiktok.com/${first}` : null
  return null
}

/** What one report is about: a page or profile on a social network, or a site. */
export function reportTarget(url: URL): { target: string; kind: 'social' | 'site' } | null {
  const social = socialTarget(url)
  if (social) return { target: social, kind: 'social' }
  const site = siteTarget(url.hostname)
  return site ? { target: site, kind: 'site' } : null
}
