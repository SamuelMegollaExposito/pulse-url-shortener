import type { Prisma, PrismaClient } from '@prisma/client';
import type { ShortUrl } from '../../domain/entities.js';
import { ConflictError } from '../../domain/errors.js';
import type {
  CreateShortUrlData,
  ListShortUrlsOptions,
  Page,
  SequenceProvider,
  ShortUrlRepository,
  UpdateShortUrlData,
} from '../../domain/ports/short-url.repository.js';
import { isUniqueViolation } from '../db/prisma-client.js';

/**
 * Prisma/PostgreSQL implementation of {@link ShortUrlRepository}.
 */
export class PrismaShortUrlRepository implements ShortUrlRepository {
  /**
   * @param prisma - Shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /** @inheritdoc */
  async create(data: CreateShortUrlData): Promise<ShortUrl> {
    try {
      return await this.prisma.shortUrl.create({ data });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(`The code "${data.code}" is already in use`, 'CODE_TAKEN');
      }
      throw error;
    }
  }

  /** @inheritdoc */
  findById(id: string): Promise<ShortUrl | null> {
    return this.prisma.shortUrl.findUnique({ where: { id } });
  }

  /** @inheritdoc */
  findByCode(code: string): Promise<ShortUrl | null> {
    return this.prisma.shortUrl.findUnique({ where: { code } });
  }

  /**
   * @inheritdoc
   * @description Served by the `(user_id, created_at DESC)` index; the page and the total count
   * are fetched in one transaction for a consistent snapshot.
   */
  async listByUser(userId: string, options: ListShortUrlsOptions): Promise<Page<ShortUrl>> {
    const where: Prisma.ShortUrlWhereInput = { userId };
    if (options.search) {
      const contains = { contains: options.search, mode: 'insensitive' as const };
      where.OR = [{ code: contains }, { title: contains }, { targetUrl: contains }];
    }
    const [items, total] = await this.prisma.$transaction([
      this.prisma.shortUrl.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: options.skip,
        take: options.take,
      }),
      this.prisma.shortUrl.count({ where }),
    ]);
    return { items, total };
  }

  /** @inheritdoc */
  update(id: string, data: UpdateShortUrlData): Promise<ShortUrl> {
    return this.prisma.shortUrl.update({ where: { id }, data });
  }

  /** @inheritdoc */
  async delete(id: string): Promise<void> {
    await this.prisma.shortUrl.delete({ where: { id } });
  }
}

/**
 * {@link SequenceProvider} backed by the `short_url_code_seq` PostgreSQL sequence.
 *
 * @description `nextval()` is atomic, non-transactional (values are never handed out twice, even
 * if the surrounding transaction rolls back) and works across any number of API replicas.
 */
export class PostgresSequenceProvider implements SequenceProvider {
  /**
   * @param prisma - Shared Prisma client.
   * @param sequenceName - Name of the sequence (whitelisted, not user input).
   */
  constructor(
    private readonly prisma: PrismaClient,
    private readonly sequenceName = 'short_url_code_seq',
  ) {}

  /** @inheritdoc */
  async next(): Promise<number> {
    const rows = await this.prisma.$queryRaw<
      { value: bigint }[]
    >`SELECT nextval(${this.sequenceName}::regclass) AS value`;
    return Number(rows[0]!.value);
  }
}
