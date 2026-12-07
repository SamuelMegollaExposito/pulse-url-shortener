/**
 * Infrastructure used by the integration suite. Defaults target the local Docker Compose stack;
 * CI overrides them through `TEST_DATABASE_URL` / `TEST_REDIS_URL`.
 *
 * Redis logical database 1 and the dedicated `pulse_test` database isolate test data from the
 * development data set.
 */
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://pulse:pulse@localhost:5434/pulse_test?schema=public';

export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6380/1';
