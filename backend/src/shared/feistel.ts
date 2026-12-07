import { createHmac } from 'node:crypto';

/** Width of the permutation domain in bits (2^40 ≈ 1.1 × 10^12 values). */
export const FEISTEL_DOMAIN_BITS = 40;
/** Largest input accepted by {@link FeistelPermutation.encrypt}. */
export const FEISTEL_MAX_VALUE = 2 ** FEISTEL_DOMAIN_BITS - 1;

const HALF_BITS = FEISTEL_DOMAIN_BITS / 2;
const HALF_SIZE = 2 ** HALF_BITS;
const HALF_MASK = HALF_SIZE - 1;
const ROUNDS = 4;

/**
 * Keyed, format-preserving pseudo-random permutation over `[0, 2^40)`, built as a balanced
 * Feistel network.
 *
 * @description
 * **Why?** A database sequence gives unique ids for free, but exposing them (`/1`, `/2`, `/3`)
 * leaks business volume and lets anyone enumerate every link. Hashing ids would hide them but
 * introduces collisions. A *permutation* gets both properties at once:
 *
 *  - **Bijective** → distinct inputs always map to distinct outputs: zero collisions, no retry
 *    loop, no "check if the code exists" round-trip.
 *  - **Keyed & pseudo-random** → without `secret`, consecutive ids produce unrelated codes, so
 *    the sequence cannot be predicted or enumerated.
 *
 * **How?** The 40-bit input is split into two 20-bit halves `(L, R)`. Each of the 4 rounds does
 * `(L, R) ← (R, L ⊕ F_k(R))` where `F_k` is HMAC-SHA256 keyed with a per-round sub-key and
 * truncated to 20 bits. Luby–Rackoff proves 4 rounds with a PRF yield a strong PRP. The
 * structure is invertible regardless of `F`, which {@link decrypt} demonstrates.
 *
 * Arithmetic uses multiplication/division instead of bit shifts because JS bitwise operators
 * truncate to 32 bits, while values here reach 40 bits (still well within 2^53).
 */
export class FeistelPermutation {
  private readonly roundKeys: Buffer[];

  /**
   * @param secret - Application secret; changing it changes every future code.
   */
  constructor(secret: string) {
    if (secret.length < 16) {
      throw new Error('Feistel secret must contain at least 16 characters');
    }
    this.roundKeys = Array.from({ length: ROUNDS }, (_, round) =>
      createHmac('sha256', secret).update(`pulse-feistel-round-${round}`).digest(),
    );
  }

  /**
   * Maps `value` to its pseudo-random image.
   *
   * @param value - Integer in `[0, 2^40)`.
   * @returns The permuted integer, also in `[0, 2^40)`.
   * @throws {RangeError} When `value` is outside the domain.
   */
  encrypt(value: number): number {
    this.assertInDomain(value);
    let left = Math.floor(value / HALF_SIZE);
    let right = value % HALF_SIZE;
    for (let round = 0; round < ROUNDS; round += 1) {
      [left, right] = [right, (left ^ this.roundFunction(right, round)) >>> 0];
    }
    return left * HALF_SIZE + right;
  }

  /**
   * Inverse of {@link encrypt}.
   *
   * @param value - Integer in `[0, 2^40)`.
   * @returns The original pre-image.
   * @throws {RangeError} When `value` is outside the domain.
   */
  decrypt(value: number): number {
    this.assertInDomain(value);
    let left = Math.floor(value / HALF_SIZE);
    let right = value % HALF_SIZE;
    for (let round = ROUNDS - 1; round >= 0; round -= 1) {
      [left, right] = [(right ^ this.roundFunction(left, round)) >>> 0, left];
    }
    return left * HALF_SIZE + right;
  }

  /** F_k(x): HMAC-SHA256(k_round, x) truncated to 20 bits. */
  private roundFunction(half: number, round: number): number {
    const input = Buffer.allocUnsafe(4);
    input.writeUInt32BE(half, 0);
    const digest = createHmac('sha256', this.roundKeys[round]!).update(input).digest();
    return digest.readUInt32BE(0) & HALF_MASK;
  }

  private assertInDomain(value: number): void {
    if (!Number.isInteger(value) || value < 0 || value > FEISTEL_MAX_VALUE) {
      throw new RangeError(`Value ${value} is outside the Feistel domain [0, 2^40)`);
    }
  }
}
