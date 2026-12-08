import type { IncomingHttpHeaders } from 'node:http';

/** ISO 3166-1 user-assigned code meaning "unknown country". */
export const UNKNOWN_COUNTRY = 'ZZ';

/**
 * Country headers injected by common edge networks / reverse proxies, in priority order.
 *
 * @description Resolving geolocation at the edge (Cloudflare, CloudFront, Vercel or an nginx
 * GeoIP module) is free, accurate and keeps a ~70 MB GeoIP database out of the API image.
 */
const COUNTRY_HEADERS = [
  'cf-ipcountry',
  'cloudfront-viewer-country',
  'x-vercel-ip-country',
  'x-country-code',
] as const;

/**
 * Extracts the visitor's country from trusted proxy headers.
 *
 * @param headers - Incoming request headers.
 * @returns Upper-case ISO alpha-2 code, or `null` when no valid header is present.
 */
export function countryFromHeaders(headers: IncomingHttpHeaders): string | null {
  for (const name of COUNTRY_HEADERS) {
    const raw = headers[name];
    const value = (Array.isArray(raw) ? raw[0] : raw)?.trim().toUpperCase();
    // "XX" / "T1" are Cloudflare's markers for unknown origin and Tor.
    if (value && /^[A-Z]{2}$/.test(value) && value !== 'XX' && value !== 'T1') {
      return value;
    }
  }
  return null;
}
