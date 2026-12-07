/**
 * Domain entities.
 *
 * @description Plain TypeScript shapes, deliberately decoupled from Prisma's generated types so
 * that the application layer does not depend on the persistence technology (Dependency
 * Inversion Principle). Repositories translate between both worlds.
 */

/** Registered account. */
export interface User {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

/** User representation that is safe to return to API clients. */
export type PublicUser = Pick<User, 'id' | 'email' | 'name' | 'createdAt'>;

/** Short link owned by a user. */
export interface ShortUrl {
  id: string;
  code: string;
  targetUrl: string;
  title: string | null;
  isCustom: boolean;
  isActive: boolean;
  expiresAt: Date | null;
  clickCount: number;
  userId: string;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Click captured on the redirect hot path, before enrichment.
 *
 * @description This is the message placed on the Redis stream. It is intentionally cheap to
 * build: the IP is already pseudonymized, but `User-Agent` parsing and referrer normalization
 * are deferred to the worker.
 */
export interface RawClickEvent {
  shortUrlId: string;
  /** ISO-8601 timestamp of the redirect. */
  clickedAt: string;
  ipHash: string;
  userAgent: string;
  referrer: string | null;
  country: string | null;
}

/** Enriched click, ready to be inserted into `click_events`. */
export interface ClickEventRecord {
  shortUrlId: string;
  clickedAt: Date;
  ipHash: string;
  browser: string;
  os: string;
  deviceType: string;
  referrer: string;
  country: string;
}

/** Lifecycle status derived from `isActive` and `expiresAt`. */
export type LinkStatus = 'active' | 'disabled' | 'expired';

/**
 * Computes the effective status of a link.
 *
 * @param link - Link (or cached projection) to evaluate.
 * @param now - Reference instant (injectable for tests).
 * @returns `disabled` has precedence over `expired`.
 */
export function linkStatus(
  link: { isActive: boolean; expiresAt: Date | null },
  now: Date = new Date(),
): LinkStatus {
  if (!link.isActive) return 'disabled';
  if (link.expiresAt && link.expiresAt.getTime() <= now.getTime()) return 'expired';
  return 'active';
}

/**
 * Strips sensitive fields from a {@link User}.
 *
 * @param user - Full user entity.
 * @returns The public projection of the user.
 */
export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt };
}
