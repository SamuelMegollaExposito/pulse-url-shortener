/** Allowed custom slugs: 3–32 URL-safe characters. */
export const CUSTOM_CODE_PATTERN = /^[A-Za-z0-9_-]{3,32}$/;

/** Any syntactically valid short code (generated or custom). Used to reject junk paths early. */
export const SHORT_CODE_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

/**
 * Paths that can never be claimed as custom slugs because they collide with API routes,
 * frontend routes or well-known files served on the same origin.
 */
export const RESERVED_CODES: ReadonlySet<string> = new Set([
  'api',
  'health',
  'login',
  'logout',
  'register',
  'dashboard',
  'links',
  'admin',
  'static',
  'assets',
  'favicon.ico',
  'robots.txt',
]);

/**
 * @param code - Candidate custom slug.
 * @returns `true` when the slug is reserved (case-insensitive).
 */
export function isReservedCode(code: string): boolean {
  return RESERVED_CODES.has(code.toLowerCase());
}
