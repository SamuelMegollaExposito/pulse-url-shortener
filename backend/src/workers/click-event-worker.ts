import { setTimeout as sleep } from 'node:timers/promises';
import { enrichClick } from '../application/services/click-enricher.js';
import type { ClickEventRepository } from '../domain/ports/click-event.repository.js';
import type { ClickQueueConsumer, QueuedClick } from '../domain/ports/click-queue.js';
import type { Logger } from '../domain/ports/logger.js';

/** Tuning knobs of {@link ClickEventWorker}. */
export interface ClickWorkerOptions {
  /** Maximum messages per batch (= rows per multi-row INSERT). */
  batchSize: number;
  /** How long `XREADGROUP` blocks when the stream is empty. */
  blockMs: number;
  /** Messages pending longer than this are considered orphaned and reclaimed. */
  minIdleMs?: number;
  /** How often to scan for orphaned messages. */
  claimIntervalMs?: number;
}

/**
 * Background consumer that moves click events from Redis to PostgreSQL in batches.
 *
 * @description Processing loop:
 *  1. Periodically reclaim messages abandoned by crashed consumers (`XAUTOCLAIM`).
 *  2. Otherwise block on `XREADGROUP` for up to `batchSize` new messages.
 *  3. Enrich each event (User-Agent parsing, referrer normalization) — CPU work kept off the
 *     redirect path.
 *  4. Persist the whole batch in one transaction, then `XACK` it.
 *
 * **Adaptive batching**: `XREADGROUP` returns as soon as *any* message is available, so under
 * light load events are persisted almost immediately (small batches, low latency) while under
 * heavy load batches fill up to `batchSize` (high throughput, few SQL round-trips).
 *
 * **Delivery semantics**: acknowledging only *after* the commit gives at-least-once delivery. A
 * crash between commit and ack can duplicate a batch, an acceptable trade-off for analytics.
 */
export class ClickEventWorker {
  private running = false;
  private initialized = false;
  private loop: Promise<void> | null = null;
  private lastClaimAt = 0;
  private readonly minIdleMs: number;
  private readonly claimIntervalMs: number;

  /**
   * @param consumer - Queue consumer (dedicated Redis connection).
   * @param repository - Batch writer.
   * @param logger - Structured logger.
   * @param options - Batch size and timings.
   */
  constructor(
    private readonly consumer: ClickQueueConsumer,
    private readonly repository: ClickEventRepository,
    private readonly logger: Logger,
    private readonly options: ClickWorkerOptions,
  ) {
    this.minIdleMs = options.minIdleMs ?? 60_000;
    this.claimIntervalMs = options.claimIntervalMs ?? 30_000;
  }

  /** Creates the consumer group and starts the processing loop in the background. */
  async start(): Promise<void> {
    await this.ensureInitialized();
    this.running = true;
    this.loop = this.run();
    this.logger.info({ batchSize: this.options.batchSize }, 'Click event worker started');
  }

  /** Stops after the in-flight batch completes (at most `blockMs` later). */
  async stop(): Promise<void> {
    this.running = false;
    await this.loop;
    this.logger.info({}, 'Click event worker stopped');
  }

  /**
   * Processes a single batch.
   *
   * @param blockMs - Override of the blocking timeout (tests use a small value).
   * @returns Number of rows inserted.
   */
  async processOnce(blockMs: number = this.options.blockMs): Promise<number> {
    await this.ensureInitialized();
    let messages: QueuedClick[] = [];
    const now = Date.now();
    if (now - this.lastClaimAt >= this.claimIntervalMs) {
      this.lastClaimAt = now;
      messages = await this.consumer.claimStale(this.minIdleMs, this.options.batchSize);
    }
    if (messages.length === 0) {
      messages = await this.consumer.read(this.options.batchSize, blockMs);
    }
    if (messages.length === 0) return 0;

    const records = messages.flatMap((message) =>
      message.event ? [enrichClick(message.event)] : [],
    );
    const poison = messages.length - records.length;
    if (poison > 0) {
      this.logger.warn({ poison }, 'Discarding malformed click events');
    }

    const inserted = await this.repository.insertBatch(records);
    await this.consumer.ack(messages.map((message) => message.id));
    this.logger.info({ received: messages.length, inserted }, 'Click batch persisted');
    return inserted;
  }

  private async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.consumer.init();
    this.initialized = true;
  }

  private async run(): Promise<void> {
    let failures = 0;
    while (this.running) {
      try {
        await this.processOnce();
        failures = 0;
      } catch (error) {
        failures += 1;
        const backoffMs = Math.min(30_000, 500 * 2 ** failures);
        this.logger.error({ err: error, backoffMs }, 'Click batch failed, will retry');
        await sleep(backoffMs);
      }
    }
  }
}
