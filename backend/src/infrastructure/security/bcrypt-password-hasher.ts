import bcrypt from 'bcryptjs';
import type { PasswordHasher } from '../../domain/ports/password-hasher.js';

/**
 * bcrypt-based {@link PasswordHasher}.
 *
 * @description bcrypt embeds a random salt and its cost factor inside the hash, so no separate
 * salt column is required. The cost is configurable to keep tests fast.
 */
export class BcryptPasswordHasher implements PasswordHasher {
  /**
   * @param rounds - bcrypt cost factor (2^rounds iterations).
   */
  constructor(private readonly rounds: number) {}

  /** @inheritdoc */
  hash(plain: string): Promise<string> {
    return bcrypt.hash(plain, this.rounds);
  }

  /** @inheritdoc */
  verify(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }
}
