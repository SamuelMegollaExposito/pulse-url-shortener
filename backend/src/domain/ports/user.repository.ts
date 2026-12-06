import type { User } from '../entities.js';

/** Data required to persist a new user. */
export interface CreateUserData {
  email: string;
  name: string;
  passwordHash: string;
}

/**
 * Persistence port for {@link User} aggregates.
 *
 * @description Implemented by the infrastructure layer (Prisma). Use cases depend only on this
 * abstraction, which keeps them unit-testable with in-memory fakes.
 */
export interface UserRepository {
  /**
   * @param email - Normalized (lower-case) e-mail address.
   * @returns The user, or `null` when no account uses that e-mail.
   */
  findByEmail(email: string): Promise<User | null>;

  /**
   * @param id - User identifier (UUID).
   * @returns The user, or `null` when it does not exist.
   */
  findById(id: string): Promise<User | null>;

  /**
   * @param data - Validated user attributes.
   * @returns The persisted user.
   * @throws {ConflictError} When the e-mail is already registered (unique constraint).
   */
  create(data: CreateUserData): Promise<User>;
}
