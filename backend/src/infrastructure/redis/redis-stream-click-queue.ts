import type { Redis } from 'ioredis';
import type { RawClickEvent } from '../../domain/entities.js';
import type {
  ClickQueue,
  ClickQueueConsumer,
  QueuedClick,
} from '../../domain/ports/click-queue.js';

/** Configuration of {@link RedisStreamClickQueue}. */
export interface RedisStreamOptions {
  /** Stream key, e.g. `pulse:clicks`. */
  stream: string;
  /** Consumer group shared by every worker replica. */
  group: string;
  /** Unique name of this consumer inside the group. */
  consumer: string;
  /** Approximate cap on stream length (back-pressure safety net). */
  maxLength: number;
}

type StreamEntry = [id: string, fields: string[]];

/**
 * Click queue built on **Redis Streams** with a consumer group.
 *
 * @description Why Streams instead of a plain `LPUSH`/`BRPOP` list?
 *  - **At-least-once delivery**: a message stays in the group's Pending Entries List (PEL) until
 *    it is `XACK`ed. If a worker crashes mid-batch, another one reclaims it with `XAUTOCLAIM`.
 *  - **Horizontal scaling**: several workers in the same group receive disjoint messages.
 *  - **Bounded memory**: `XADD ... MAXLEN ~ N` trims old entries in O(1) amortized time.
 *
 * The producer side is called on the redirect path; the consumer side runs in the worker and
 * MUST use a dedicated connection, because `XREADGROUP ... BLOCK` monopolizes the socket.
 */
export class RedisStreamClickQueue implements ClickQueue, ClickQueueConsumer {
  /**
   * @param redis - Redis connection (dedicated one for consumers).
   * @param options - Stream, group and consumer names.
   */
  constructor(
    private readonly redis: Redis,
    private readonly options: RedisStreamOptions,
  ) {}

  /** @inheritdoc */
  async enqueue(event: RawClickEvent): Promise<void> {
    await this.redis.xadd(
      this.options.stream,
      'MAXLEN',
      '~',
      String(this.options.maxLength),
      '*',
      'data',
      JSON.stringify(event),
    );
  }

  /**
   * @inheritdoc
   * @description Starts the group at id `0` so events produced before the first worker boot are
   * not lost. `BUSYGROUP` (group already exists) is the expected idempotent case.
   */
  async init(): Promise<void> {
    try {
      await this.redis.xgroup('CREATE', this.options.stream, this.options.group, '0', 'MKSTREAM');
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes('BUSYGROUP')) throw error;
    }
  }

  /** @inheritdoc */
  async read(count: number, blockMs: number): Promise<QueuedClick[]> {
    const reply = (await this.redis.call(
      'XREADGROUP',
      'GROUP',
      this.options.group,
      this.options.consumer,
      'COUNT',
      String(count),
      'BLOCK',
      String(blockMs),
      'STREAMS',
      this.options.stream,
      '>',
    )) as [stream: string, entries: StreamEntry[]][] | null;
    return reply?.[0] ? reply[0][1].map(decode) : [];
  }

  /** @inheritdoc */
  async claimStale(minIdleMs: number, count: number): Promise<QueuedClick[]> {
    const reply = (await this.redis.call(
      'XAUTOCLAIM',
      this.options.stream,
      this.options.group,
      this.options.consumer,
      String(minIdleMs),
      '0-0',
      'COUNT',
      String(count),
    )) as [nextId: string, entries: (StreamEntry | null)[], deleted?: string[]];
    return reply[1].filter((entry): entry is StreamEntry => entry !== null).map(decode);
  }

  /**
   * @inheritdoc
   * @description `XACK` removes the ids from the PEL and `XDEL` frees their memory; both are sent
   * in one `MULTI` round-trip.
   */
  async ack(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.redis
      .multi()
      .xack(this.options.stream, this.options.group, ...ids)
      .xdel(this.options.stream, ...ids)
      .exec();
  }
}

/** Decodes a stream entry; malformed payloads become `event: null` (poison messages). */
function decode([id, fields]: StreamEntry): QueuedClick {
  const dataIndex = fields.indexOf('data');
  const raw = dataIndex >= 0 ? fields[dataIndex + 1] : undefined;
  try {
    const event = raw ? (JSON.parse(raw) as RawClickEvent) : null;
    const valid =
      event !== null && typeof event.shortUrlId === 'string' && typeof event.ipHash === 'string';
    return { id, event: valid ? event : null };
  } catch {
    return { id, event: null };
  }
}
