import { loadEnv } from './config/env.js';
import { loadDotEnv } from './config/load-dotenv.js';
import { createContainer } from './container.js';
import { buildApp } from './http/app.js';

/**
 * HTTP API entry point.
 *
 * @description Boots the container, starts listening and installs graceful-shutdown handlers so
 * in-flight requests finish and connections are closed cleanly on `SIGTERM` (Docker stop).
 * With `RUN_WORKER_IN_PROCESS=true` the click worker runs in the same process (development).
 */
async function main(): Promise<void> {
  loadDotEnv();
  const env = loadEnv();
  const container = createContainer(env);
  const app = await buildApp(container);
  const worker = env.RUN_WORKER_IN_PROCESS ? container.createClickWorker() : null;

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, 'Shutting down');
    await app.close();
    await worker?.stop();
    await container.dispose();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  await app.listen({ host: env.HOST, port: env.PORT });
  await worker?.start();
}

main().catch((error: unknown) => {
  console.error('Fatal error during startup', error);
  process.exit(1);
});
