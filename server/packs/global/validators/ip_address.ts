import { isIP } from 'node:net'
import type { Finding, Validator } from '../../../engine/types.ts'
import { pick } from '../../../lib/i18n.ts'
import { isLocalAddress } from '../../../lib/local-address.ts'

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
    if (isLocalAddress(ip)) {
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
