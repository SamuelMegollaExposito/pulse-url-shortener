import { toPublicUser, type PublicUser } from '../../domain/entities.js';
import { ConflictError, NotFoundError, UnauthorizedError } from '../../domain/errors.js';
import type { PasswordHasher } from '../../domain/ports/password-hasher.js';
import type { UserRepository } from '../../domain/ports/user.repository.js';
import type { LoginInput, RegisterInput } from '../dto/auth.dto.js';

/**
 * Authentication use cases: registration, credential verification and profile lookup.
 *
 * @description Token issuance is intentionally *not* handled here: signing a JWT is a transport
 * concern owned by the HTTP adapter. The service only answers "who is this user?".
 */
export class AuthService {
  /**
   * Pre-computed hash used to keep the response time of a login with an unknown e-mail
   * indistinguishable from one with a wrong password (mitigates user enumeration).
   */
  private dummyHash: Promise<string> | null = null;

  /**
   * @param users - User persistence port.
   * @param hasher - Password hashing port.
   */
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  /**
   * Creates a new account.
   *
   * @param input - Validated registration payload (e-mail already lower-cased).
   * @returns The public representation of the new user.
   * @throws {ConflictError} When the e-mail is already registered.
   */
  async register(input: RegisterInput): Promise<PublicUser> {
    const existing = await this.users.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this e-mail already exists', 'EMAIL_TAKEN');
    }
    const passwordHash = await this.hasher.hash(input.password);
    const user = await this.users.create({ email: input.email, name: input.name, passwordHash });
    return toPublicUser(user);
  }

  /**
   * Verifies a pair of credentials.
   *
   * @param input - Validated login payload.
   * @returns The authenticated user.
   * @throws {UnauthorizedError} When the e-mail is unknown or the password does not match.
   */
  async login(input: LoginInput): Promise<PublicUser> {
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      // Burn the same CPU time as a real verification before failing.
      await this.hasher.verify(input.password, await this.getDummyHash());
      throw new UnauthorizedError('Invalid e-mail or password', 'INVALID_CREDENTIALS');
    }
    const valid = await this.hasher.verify(input.password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid e-mail or password', 'INVALID_CREDENTIALS');
    }
    return toPublicUser(user);
  }

  /**
   * @param userId - Identifier taken from a verified JWT.
   * @returns The user's public profile.
   * @throws {NotFoundError} When the account was deleted after the token was issued.
   */
  async getProfile(userId: string): Promise<PublicUser> {
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }
    return toPublicUser(user);
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash('timing-attack-mitigation-placeholder');
    return this.dummyHash;
  }
}
