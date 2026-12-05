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
 * Strips sensitive fields from a {@link User}.
 *
 * @param user - Full user entity.
 * @returns The public projection of the user.
 */
export function toPublicUser(user: User): PublicUser {
  return { id: user.id, email: user.email, name: user.name, createdAt: user.createdAt };
}
