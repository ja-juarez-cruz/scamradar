import { BlockList, isIP } from 'node:net'
import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'

// Addresses that only work inside a home or office network, or on the device itself.
const LOCAL = new BlockList()
for (const [network, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) {
  LOCAL.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) LOCAL.addSubnet(network, prefix, 'ipv6')

/** The IP in a URL's host, without IPv6 brackets, or null when the host is a name. */
export function hostIp(url: URL): string | null {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  return isIP(host) ? host : null
}

/**
 * A link to a bare IP address. Stores, banks and couriers always use a name people can read;
 * a number hides who owns the site and skips the domain checks. Nothing is sent to the address.
 */
const validator: Validator = {
  id: 'global.ip_address',
  async run({ url, locale }): Promise<Finding> {
    const ip = url && hostIp(url)
    if (!ip) {
      return {
        status: 'no_data', risk: null, confidence: 0, quiet: true,
        title: pick(locale, 'Usa un nombre de dominio', 'It uses a domain name'),
        detail: '',
      }
    }
    if (LOCAL.check(ip, isIP(ip) === 4 ? 'ipv4' : 'ipv6')) {
      return {
        status: 'no_data', risk: null, confidence: 0,
        title: pick(locale, 'Es una dirección de red local', 'It is a local network address'),
        detail: pick(
          locale,
          `${ip} solo funciona dentro de una casa u oficina, como la página de un módem. No es una tienda en internet.`,
          `${ip} only works inside a home or office, like a router's page. It is not an online store.`,
        ),
      }
    }
    return {
      status: 'ok', risk: 0.9, confidence: 0.9,
      title: pick(locale, 'Lleva a una IP, no a un dominio', 'It goes to an IP, not a domain'),
      detail: pick(
        locale,
        `La dirección es solo un número (${ip}). Las tiendas, bancos y paqueterías reales siempre usan un nombre, como tienda.com. Un número oculta quién es el dueño del sitio y evita las revisiones de dominio.`,
        `The address is just a number (${ip}). Real stores, banks and couriers always use a name, like store.com. A number hides who owns the site and avoids domain checks.`,
      ),
    }
  },
}

export default validator
