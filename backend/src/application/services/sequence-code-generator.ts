import type { CodeGenerator } from '../../domain/ports/code-generator.js';
import type { SequenceProvider } from '../../domain/ports/short-url.repository.js';
import { encodeBase62 } from '../../shared/base62.js';
import { FEISTEL_MAX_VALUE, FeistelPermutation } from '../../shared/feistel.js';

/** Fixed length of generated codes: 62^7 > 2^40, so every permuted id fits. */
export const GENERATED_CODE_LENGTH = 7;

/**
 * Generates short codes as `Base62(Feistel_k(nextval(sequence)))`.
 *
 * @description Pipeline:
 *  1. **PostgreSQL sequence** → globally unique integer, safe under concurrency and across
 *     multiple API replicas, never reused even after rollbacks.
 *  2. **Feistel permutation** → bijective, keyed scrambling: still unique, no longer guessable.
 *  3. **Base62, left-padded to 7 chars** → compact, URL-safe, constant-length code.
 *
 * Uniqueness is therefore guaranteed by construction; the only possible conflict is with a
 * user-chosen custom slug of identical spelling, which the caller resolves by retrying.
 */
export class SequenceCodeGenerator implements CodeGenerator {
  private readonly permutation: FeistelPermutation;

  /**
   * @param sequence - Monotonic id source.
   * @param secret - Feistel key (`CODE_SECRET`).
   */
  constructor(
    private readonly sequence: SequenceProvider,
    secret: string,
  ) {
    this.permutation = new FeistelPermutation(secret);
  }

  /**
   * @inheritdoc
   * @throws {Error} When the 2^40 id space is exhausted (≈1.1 trillion links).
   */
  async generate(): Promise<string> {
    const id = await this.sequence.next();
    if (id > FEISTEL_MAX_VALUE) {
      throw new Error('Short code space exhausted: increase FEISTEL_DOMAIN_BITS');
    }
    return encodeBase62(this.permutation.encrypt(id), GENERATED_CODE_LENGTH);
  }
}
