import { loadEnv } from './config/env.js';
import { loadDotEnv } from './config/load-dotenv.js';
import { createContainer } from './container.js';

/**
 * Analytics worker entry point (runs as its own container / process).
 *
 * @description Scaling the worker independently from the API is the main reason to keep it in
 * a separate process: redirect traffic and ingestion throughput can be tuned separately, and a
 * slow database never back-pressures HTTP handlers.
 */
async function main(): Promise<void> {
  loadDotEnv();
  const container = createContainer(loadEnv());
  const worker = container.createClickWorker();

  const shutdown = async (signal: string) => {
    container.logger.info({ signal }, 'Worker shutting down');
    await worker.stop();
    await container.dispose();
    process.exit(0);
  };
  process.once('SIGTERM', () => void shutdown('SIGTERM'));
  process.once('SIGINT', () => void shutdown('SIGINT'));

  await worker.start();
}

main().catch((error: unknown) => {
  console.error('Fatal error in click worker', error);
  process.exit(1);
});
