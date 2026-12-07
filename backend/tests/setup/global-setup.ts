import { execSync } from 'node:child_process';
import { TEST_DATABASE_URL } from './test-env.js';

/**
 * Runs once before the integration project: brings the test database schema up to date with
 * the same migrations used in production (`prisma migrate deploy`).
 */
export default function setup(): void {
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: 'pipe',
  });
}
