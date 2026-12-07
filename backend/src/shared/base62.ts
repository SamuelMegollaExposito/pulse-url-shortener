/**
 * Base62 codec.
 *
 * @description Base62 uses the 62 URL-safe alphanumeric characters `[0-9A-Za-z]`, so encoded values
 * never need percent-encoding and contain no ambiguous punctuation. Each character carries
 * log2(62) ≈ 5.95 bits, which means 7 characters address 62^7 ≈ 3.52 × 10^12 distinct codes.
 *
 * Algorithm (encode): repeated Euclidean division by 62, collecting remainders as digits from
 * least to most significant — O(log62 n) time and space.
 */

/** Ordered digit alphabet: index = digit value. */
export const BASE62_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

const BASE = BASE62_ALPHABET.length;

/** Reverse lookup table: char code → digit value (or -1). Built once, O(1) per lookup. */
const DIGIT_VALUES: Int8Array = (() => {
  const table = new Int8Array(128).fill(-1);
  for (let index = 0; index < BASE; index += 1) {
    table[BASE62_ALPHABET.charCodeAt(index)] = index;
  }
  return table;
})();

/**
 * Encodes a non-negative integer as a Base62 string.
 *
 * @param value - Non-negative safe integer (≤ 2^53 − 1).
 * @param minLength - Left-pads the result with the zero digit (`"0"`) up to this length.
 * @returns The Base62 representation of `value`.
 * @throws {RangeError} When `value` is negative, fractional or above `Number.MAX_SAFE_INTEGER`.
 *
 * @example
 * encodeBase62(0);        // "0"
 * encodeBase62(61);       // "z"
 * encodeBase62(62);       // "10"
 * encodeBase62(125, 4);   // "0021"
 */
export function encodeBase62(value: number, minLength = 1): string {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`Base62 can only encode non-negative safe integers, received ${value}`);
  }
  let remaining = value;
  let encoded = '';
  do {
    encoded = BASE62_ALPHABET[remaining % BASE] + encoded;
    remaining = Math.floor(remaining / BASE);
  } while (remaining > 0);
  return encoded.padStart(minLength, BASE62_ALPHABET[0]);
}

/**
 * Decodes a Base62 string back into an integer (Horner's method).
 *
 * @param encoded - Base62 string (case-sensitive).
 * @returns The decoded integer.
 * @throws {RangeError} When the input is empty, contains a non-Base62 character or overflows
 * `Number.MAX_SAFE_INTEGER`.
 */
export function decodeBase62(encoded: string): number {
  if (encoded.length === 0) {
    throw new RangeError('Cannot decode an empty Base62 string');
  }
  let value = 0;
  for (const char of encoded) {
    const code = char.charCodeAt(0);
    const digit = code < 128 ? DIGIT_VALUES[code]! : -1;
    if (digit < 0) {
      throw new RangeError(`Invalid Base62 character "${char}"`);
    }
    value = value * BASE + digit;
    if (!Number.isSafeInteger(value)) {
      throw new RangeError('Base62 value exceeds Number.MAX_SAFE_INTEGER');
    }
  }
  return value;
}
