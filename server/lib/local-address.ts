import { BlockList, isIP } from 'node:net'

// Addresses that only work inside a home or office network, on the device itself, or inside the cloud.
const LOCAL = new BlockList()
for (const [network, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) {
  LOCAL.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) LOCAL.addSubnet(network, prefix, 'ipv6')

/** True for an IP address that is not on the public internet. */
export function isLocalAddress(ip: string): boolean {
  const version = isIP(ip)
  if (version === 0) return false
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return LOCAL.check(mapped[1], 'ipv4')
  return LOCAL.check(ip, version === 4 ? 'ipv4' : 'ipv6')
}
