import type { RawClickEvent } from '../entities.js';

/**
 * Producer side of the asynchronous click pipeline.
 */
export interface ClickQueue {
  /**
   * Appends a click to the queue.
   *
   * @param event - Raw click captured on the redirect path.
   * @returns Resolves once the broker acknowledged the write. Callers on the hot path do **not**
   * await it (fire-and-forget).
   */
  enqueue(event: RawClickEvent): Promise<void>;
}

/** A message read from the queue, identified by its broker id. */
export interface QueuedClick {
  id: string;
  /** `null` when the payload could not be decoded (poison message). */
  event: RawClickEvent | null;
}

/**
 * Consumer side of the asynchronous click pipeline (at-least-once delivery).
 */
export interface ClickQueueConsumer {
  /** Idempotently creates the consumer group. */
  init(): Promise<void>;

  /**
   * Reads up to `count` new messages, blocking up to `blockMs` when the queue is empty.
   */
  read(count: number, blockMs: number): Promise<QueuedClick[]>;

  /**
   * Takes ownership of messages delivered to a consumer that crashed before acknowledging them.
   *
   * @param minIdleMs - Only messages pending for at least this long are claimed.
   * @param count - Maximum messages to claim.
   */
  claimStale(minIdleMs: number, count: number): Promise<QueuedClick[]>;

  /** Acknowledges (and removes) processed messages. */
  ack(ids: string[]): Promise<void>;
}
