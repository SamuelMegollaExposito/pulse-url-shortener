import { createHmac } from 'node:crypto';
import { isIPv4, isIPv6 } from 'node:net';

/**
 * Truncates an IP address to a network prefix (k-anonymity style generalization).
 *
 * @param ip - IPv4, IPv6 or IPv4-mapped IPv6 (`::ffff:1.2.3.4`) address.
 * @returns IPv4 → `/24` (last octet zeroed); IPv6 → `/48` (first three hextets); anything else
 * is returned unchanged.
 *
 * @description This mirrors the "IP anonymization" approach used by mainstream analytics
 * products: the address can no longer identify a single host, yet still distinguishes
 * networks well enough to approximate unique visitors.
 */
export function truncateIp(ip: string): string {
  const mapped = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIPv4(mapped)) {
    const octets = mapped.split('.');
    return `${octets[0]}.${octets[1]}.${octets[2]}.0`;
  }
  if (isIPv6(mapped)) {
    const [head = ''] = mapped.split('::');
    const hextets = head.split(':').filter((part) => part.length > 0);
    while (hextets.length < 3) hextets.push('0');
    return `${hextets.slice(0, 3).join(':')}::`;
  }
  return mapped;
}

/**
 * Privacy-preserving IP pseudonymizer.
 *
 * @description Raw IP addresses are personal data under GDPR. They are never stored nor queued:
 * the address is first truncated ({@link truncateIp}) and then hashed with HMAC-SHA256 and a
 * server-side secret. The keyed hash defeats rainbow-table reversal (the IPv4 space is only
 * 2^32, so a plain SHA-256 would be trivially brute-forced), while equal inputs still produce
 * equal hashes, which is all `COUNT(DISTINCT ip_hash)` needs.
 */
export class IpAnonymizer {
  /**
   * @param secret - HMAC key (`IP_HASH_SECRET`).
   */
  constructor(private readonly secret: string) {}

  /**
   * @param ip - Client IP address.
   * @returns 64-character hex pseudonym.
   */
  hash(ip: string): string {
    return createHmac('sha256', this.secret).update(truncateIp(ip)).digest('hex');
  }
}
