import { existsSync } from 'node:fs';

/**
 * Loads a local `.env` file into `process.env` when present.
 *
 * @description Uses Node's native `process.loadEnvFile` (no `dotenv` dependency). Variables that
 * are already defined in the environment (e.g. by Docker) are never overridden.
 *
 * @param path - Location of the env file, relative to the working directory.
 */
export function loadDotEnv(path = '.env'): void {
  if (existsSync(path)) {
    process.loadEnvFile(path);
  }
}
