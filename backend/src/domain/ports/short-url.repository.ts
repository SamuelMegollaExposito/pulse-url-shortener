import type { ShortUrl } from '../entities.js';

/** Attributes required to persist a new short URL. */
export interface CreateShortUrlData {
  code: string;
  targetUrl: string;
  title: string | null;
  isCustom: boolean;
  expiresAt: Date | null;
  userId: string;
}

/** Mutable attributes of a short URL (all optional, `null` clears a nullable column). */
export interface UpdateShortUrlData {
  targetUrl?: string;
  title?: string | null;
  isActive?: boolean;
  expiresAt?: Date | null;
}

/** Pagination & filtering options for listings. */
export interface ListShortUrlsOptions {
  skip: number;
  take: number;
  /** Case-insensitive match against code, title or target URL. */
  search?: string;
}

/** One page of results plus the total count for the same filter. */
export interface Page<T> {
  items: T[];
  total: number;
}

/**
 * Persistence port for {@link ShortUrl} aggregates.
 */
export interface ShortUrlRepository {
  /**
   * @param data - Validated attributes.
   * @returns The persisted link.
   * @throws {ConflictError} When `code` is already taken (unique index).
   */
  create(data: CreateShortUrlData): Promise<ShortUrl>;

  /** @returns The link or `null`. */
  findById(id: string): Promise<ShortUrl | null>;

  /** @returns The link or `null` — the lookup behind every cache miss on the redirect path. */
  findByCode(code: string): Promise<ShortUrl | null>;

  /**
   * @param userId - Owner.
   * @param options - Pagination and search.
   * @returns Newest links first.
   */
  listByUser(userId: string, options: ListShortUrlsOptions): Promise<Page<ShortUrl>>;

  /** @returns The updated link. */
  update(id: string, data: UpdateShortUrlData): Promise<ShortUrl>;

  /** Deletes the link and (via `ON DELETE CASCADE`) its click events. */
  delete(id: string): Promise<void>;
}

/**
 * Source of monotonically increasing, never reused integers (a PostgreSQL `SEQUENCE`).
 */
export interface SequenceProvider {
  /** @returns The next value of the sequence. */
  next(): Promise<number>;
}
