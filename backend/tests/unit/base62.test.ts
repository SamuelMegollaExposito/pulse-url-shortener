import { describe, expect, it } from 'vitest';
import { BASE62_ALPHABET, decodeBase62, encodeBase62 } from '../../src/shared/base62.js';

describe('Base62 codec', () => {
  it('uses 62 unique URL-safe characters', () => {
    expect(BASE62_ALPHABET).toHaveLength(62);
    expect(new Set(BASE62_ALPHABET).size).toBe(62);
    expect(BASE62_ALPHABET).toMatch(/^[0-9A-Za-z]+$/);
  });

  it.each([
    [0, '0'],
    [9, '9'],
    [10, 'A'],
    [35, 'Z'],
    [36, 'a'],
    [61, 'z'],
    [62, '10'],
    [3843, 'zz'],
    [3844, '100'],
  ])('encodes %i as "%s"', (value, expected) => {
    expect(encodeBase62(value)).toBe(expected);
    expect(decodeBase62(expected)).toBe(value);
  });

  it('left-pads to the requested length with the zero digit', () => {
    expect(encodeBase62(125, 4)).toBe('0021');
    expect(encodeBase62(62 ** 7 - 1, 7)).toBe('zzzzzzz');
  });

  it('round-trips random and boundary values', () => {
    const samples = [1, 2 ** 31, 2 ** 40 - 1, Number.MAX_SAFE_INTEGER];
    for (let index = 0; index < 5000; index += 1) {
      samples.push(Math.floor(Math.random() * Number.MAX_SAFE_INTEGER));
    }
    for (const value of samples) {
      expect(decodeBase62(encodeBase62(value))).toBe(value);
    }
  });

  it('preserves numeric order for equal-length codes', () => {
    const codes = [5, 100, 4000, 99_999].map((value) => encodeBase62(value, 6));
    expect([...codes].sort()).toEqual(codes);
  });

  it('rejects values it cannot represent exactly', () => {
    expect(() => encodeBase62(-1)).toThrow(RangeError);
    expect(() => encodeBase62(1.5)).toThrow(RangeError);
    expect(() => encodeBase62(Number.MAX_SAFE_INTEGER + 2)).toThrow(RangeError);
  });

  it('rejects malformed input when decoding', () => {
    expect(() => decodeBase62('')).toThrow(RangeError);
    expect(() => decodeBase62('abc-')).toThrow(/Invalid Base62 character/);
    expect(() => decodeBase62('ñ')).toThrow(RangeError);
    expect(() => decodeBase62('z'.repeat(12))).toThrow(/MAX_SAFE_INTEGER/);
  });
});
