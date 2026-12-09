/** Label used when the visit carries no `Referer` header (typed URL, e-mail client, app...). */
export const DIRECT_REFERRER = 'Direct';

/** Maps redirector / regional hosts to the canonical traffic source. */
const HOST_ALIASES: Record<string, string> = {
  't.co': 'x.com',
  'twitter.com': 'x.com',
  'mobile.twitter.com': 'x.com',
  'l.facebook.com': 'facebook.com',
  'lm.facebook.com': 'facebook.com',
  'm.facebook.com': 'facebook.com',
  'l.instagram.com': 'instagram.com',
  'lnkd.in': 'linkedin.com',
  'out.reddit.com': 'reddit.com',
  'old.reddit.com': 'reddit.com',
};

/**
 * Reduces a full `Referer` URL to its host name.
 *
 * @param referrer - Raw header value, possibly `null` or malformed.
 * @returns `"Direct"` when absent, `"Unknown"` when unparsable, otherwise the lower-cased host
 * without a leading `www.` (e.g. `https://www.google.es/search?q=x` → `google.es`). Android app
 * referrers keep their package name (`android-app://com.slack` → `com.slack`).
 *
 * @description Storing only the host keeps cardinality low (better GROUP BY performance) and
 * avoids persisting search terms or other personal data contained in query strings.
 */
export function normalizeReferrer(referrer: string | null | undefined): string {
  if (!referrer || referrer.trim().length === 0) return DIRECT_REFERRER;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '');
    if (host.length === 0) return 'Unknown';
    return (HOST_ALIASES[host] ?? host).slice(0, 255);
  } catch {
    return 'Unknown';
  }
}
