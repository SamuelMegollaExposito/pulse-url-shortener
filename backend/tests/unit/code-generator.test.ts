import { describe, expect, it } from 'vitest';
import {
  GENERATED_CODE_LENGTH,
  SequenceCodeGenerator,
} from '../../src/application/services/sequence-code-generator.js';
import type { SequenceProvider } from '../../src/domain/ports/short-url.repository.js';
import { FEISTEL_MAX_VALUE, FeistelPermutation } from '../../src/shared/feistel.js';

const SECRET = 'unit-test-feistel-secret';

/** In-memory replacement for the PostgreSQL sequence. */
class FakeSequence implements SequenceProvider {
  constructor(private value = 0) {}
  async next(): Promise<number> {
    this.value += 1;
    return this.value;
  }
}

describe('FeistelPermutation', () => {
  const permutation = new FeistelPermutation(SECRET);

  it('is invertible (decrypt ∘ encrypt = identity)', () => {
    for (const value of [0, 1, 2, 1_048_575, 1_048_576, 123_456_789, FEISTEL_MAX_VALUE]) {
      expect(permutation.decrypt(permutation.encrypt(value))).toBe(value);
    }
  });

  it('is a bijection: 50k sequential inputs give 50k distinct outputs', () => {
    const outputs = new Set<number>();
    for (let value = 0; value < 50_000; value += 1) {
      const encrypted = permutation.encrypt(value);
      expect(encrypted).toBeGreaterThanOrEqual(0);
      expect(encrypted).toBeLessThanOrEqual(FEISTEL_MAX_VALUE);
      outputs.add(encrypted);
    }
    expect(outputs.size).toBe(50_000);
  });

  it('scatters consecutive ids across the whole domain (not predictable)', () => {
    const outputs = Array.from({ length: 1000 }, (_, index) => permutation.encrypt(index + 1));
    const gaps = outputs.slice(1).map((value, index) => Math.abs(value - outputs[index]!));
    const adjacent = gaps.filter((gap) => gap < 1000).length;
    const meanGap = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
    expect(adjacent).toBeLessThan(5);
    // For uniformly random values in [0, N), E|X − Y| = N/3.
    expect(meanGap).toBeGreaterThan(FEISTEL_MAX_VALUE / 5);
  });

  it('depends on the secret key', () => {
    const other = new FeistelPermutation('a-completely-different-secret');
    const same = [1, 2, 3, 4, 5].filter(
      (value) => permutation.encrypt(value) === other.encrypt(value),
    );
    expect(same).toHaveLength(0);
  });

  it('rejects weak secrets and out-of-domain values', () => {
    expect(() => new FeistelPermutation('short')).toThrow();
    expect(() => permutation.encrypt(-1)).toThrow(RangeError);
    expect(() => permutation.encrypt(FEISTEL_MAX_VALUE + 1)).toThrow(RangeError);
    expect(() => permutation.encrypt(1.5)).toThrow(RangeError);
  });
});

describe('SequenceCodeGenerator', () => {
  it('produces fixed-length Base62 codes', async () => {
    const generator = new SequenceCodeGenerator(new FakeSequence(), SECRET);
    for (let index = 0; index < 100; index += 1) {
      expect(await generator.generate()).toMatch(
        new RegExp(`^[0-9A-Za-z]{${GENERATED_CODE_LENGTH}}$`),
      );
    }
  });

  it('never repeats a code for distinct sequence values', async () => {
    const generator = new SequenceCodeGenerator(new FakeSequence(), SECRET);
    const codes = new Set<string>();
    for (let index = 0; index < 20_000; index += 1) codes.add(await generator.generate());
    expect(codes.size).toBe(20_000);
  });

  it('is deterministic for a given secret and id', async () => {
    const first = await new SequenceCodeGenerator(new FakeSequence(41), SECRET).generate();
    const second = await new SequenceCodeGenerator(new FakeSequence(41), SECRET).generate();
    expect(first).toBe(second);
  });

  it('fails loudly once the id space is exhausted', async () => {
    const generator = new SequenceCodeGenerator(new FakeSequence(FEISTEL_MAX_VALUE), SECRET);
    await expect(generator.generate()).rejects.toThrow(/exhausted/);
  });
});
