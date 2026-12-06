/**
 * One-way password hashing port.
 *
 * @description Abstracts the hashing algorithm (bcrypt today, argon2 tomorrow) away from the
 * authentication use cases.
 */
export interface PasswordHasher {
  /**
   * @param plain - Plain-text password.
   * @returns A salted hash safe to store.
   */
  hash(plain: string): Promise<string>;

  /**
   * @param plain - Candidate plain-text password.
   * @param hash - Previously stored hash.
   * @returns `true` when the password matches the hash.
   */
  verify(plain: string, hash: string): Promise<boolean>;
}
