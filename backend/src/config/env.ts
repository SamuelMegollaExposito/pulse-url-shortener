import { z } from 'zod';

/**
 * Parses a `"true" | "false"` environment string into a boolean.
 *
 * @description `z.coerce.boolean()` treats any non-empty string (including `"false"`) as `true`,
 * so an explicit enum is used instead.
 */
const booleanFlag = (defaultValue: boolean) =>
  z
    .enum(['true', 'false'])
    .default(defaultValue ? 'true' : 'false')
    .transform((value) => value === 'true');

/**
 * Comma separated list of origins, e.g. `http://a.com,http://b.com`.
 */
const csvList = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

/**
 * Declarative schema of every environment variable consumed by the backend.
 *
 * @description Validating configuration at boot time ("fail fast") prevents the service from
 * starting with a missing secret or a malformed URL and surfacing the problem only at runtime.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /**
   * Which upstream proxies may set `X-Forwarded-For`: `true`, `false` or a comma separated list
   * of IPs/CIDRs/keywords understood by `proxy-addr`. Trusting every hop would let any client
   * spoof its IP and bypass the rate limiter, so only private networks are trusted by default.
   */
  TRUST_PROXY: z
    .string()
    .default('loopback,linklocal,uniquelocal')
    .transform((value): boolean | string[] => {
      if (value === 'true') return true;
      if (value === 'false') return false;
      return value.split(',').map((item) => item.trim());
    }),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),
  CORS_ORIGINS: csvList,

  /** Key of the Feistel permutation that scrambles generated codes. */
  CODE_SECRET: z.string().min(16, 'CODE_SECRET must be at least 16 characters long'),
  /** HMAC key used to pseudonymize visitor IP addresses. */
  IP_HASH_SECRET: z.string().min(16, 'IP_HASH_SECRET must be at least 16 characters long'),

  CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  NEGATIVE_CACHE_TTL_SECONDS: z.coerce.number().int().positive().default(30),

  RATE_LIMIT_REDIRECT_MAX: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_REDIRECT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_CREATE_MAX: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_CREATE_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_AUTH_MAX: z.coerce.number().int().positive().default(10),
  RATE_LIMIT_AUTH_WINDOW_MS: z.coerce.number().int().positive().default(60_000),

  CLICK_STREAM_KEY: z.string().min(1).default('pulse:clicks'),
  CLICK_STREAM_MAX_LENGTH: z.coerce.number().int().positive().default(1_000_000),
  WORKER_BATCH_SIZE: z.coerce.number().int().min(1).max(5000).default(500),
  WORKER_BLOCK_MS: z.coerce.number().int().min(10).default(2000),
  /** Runs the click worker inside the API process (handy for local development). */
  RUN_WORKER_IN_PROCESS: booleanFlag(false),
});

/** Strongly typed, validated runtime configuration. */
export type Env = z.infer<typeof envSchema>;

/**
 * Validates and returns the runtime configuration.
 *
 * @param source - Key/value source to read from (defaults to `process.env`; tests inject their own).
 * @returns The frozen, validated configuration object.
 * @throws {Error} When one or more variables are missing or invalid; the message lists every issue.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Readonly<Env> {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return Object.freeze(parsed.data);
}
