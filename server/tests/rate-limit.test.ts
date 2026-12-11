import { expect, test } from 'vitest'
import { clientKey, RateLimiter } from '../lib/rate-limit.ts'

test('allows a burst, then one request per interval', () => {
  const limiter = new RateLimiter({ burst: 3, refillMs: 3_000 })
  expect([1, 2, 3].map(() => limiter.take('a', 0))).toEqual([0, 0, 0])
  expect(limiter.take('a', 0)).toBe(3)
  expect(limiter.take('a', 2_000)).toBe(1) // Insisting does not make the wait longer.
  expect(limiter.take('a', 3_000)).toBe(0)
  expect(limiter.take('a', 3_000)).toBe(3)
})

test('each person has their own limit, and memory stays bounded', () => {
  const limiter = new RateLimiter({ burst: 1, refillMs: 60_000, maxKeys: 2 })
  expect(limiter.take('a', 0)).toBe(0)
  expect(limiter.take('b', 0)).toBe(0)
  expect(limiter.take('a', 0)).toBe(60)
  expect(limiter.take('c', 0)).toBe(0) // Drops b, the least recently seen.
  expect(limiter.take('a', 0)).toBe(60)
  expect(limiter.take('b', 0)).toBe(0)
})

test('reads the address CloudFront saw, without its port', () => {
  expect(clientKey('192.0.2.2:51234')).toBe('192.0.2.2')
  expect(clientKey('::ffff:192.0.2.2:443')).toBe('192.0.2.2')
  for (const value of [undefined, '', 'x', '192.0.2.2', '192.0.2.2, 10.0.0.1:1']) expect(clientKey(value)).toBe('unknown')
})

test('groups IPv6 addresses of the same network', () => {
  expect(clientKey('2001:0db8:85a3::8a2e:0370:7334:51234')).toBe('2001:db8:85a3:0::/64')
  expect(clientKey('2001:db8:85a3:0:ffff::1:443')).toBe('2001:db8:85a3:0::/64')
  expect(clientKey('2001:db8:85a3:1::1:443')).not.toBe(clientKey('2001:db8:85a3:0::1:443'))
  expect(clientKey('::1:443')).toBe('0:0:0:0::/64')
})
