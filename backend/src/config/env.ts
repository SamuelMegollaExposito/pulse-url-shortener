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
  TRUST_PROXY: booleanFlag(true),

  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),

  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters long'),
  JWT_EXPIRES_IN: z.string().default('12h'),
  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),

  PUBLIC_BASE_URL: z.url().default('http://localhost:3000'),
  CORS_ORIGINS: csvList,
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
