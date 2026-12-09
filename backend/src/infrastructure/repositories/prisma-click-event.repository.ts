import type { PrismaClient } from '@prisma/client';
import type { ClickEventRecord } from '../../domain/entities.js';
import type { ClickEventRepository } from '../../domain/ports/click-event.repository.js';

/**
 * Batch writer for `click_events`.
 */
export class PrismaClickEventRepository implements ClickEventRepository {
  /**
   * @param prisma - Shared Prisma client.
   */
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * @inheritdoc
   * @description Inside a single transaction:
   *  1. Drop events whose link was deleted meanwhile (otherwise the FK would abort the batch).
   *  2. Multi-row `INSERT` via `createMany` — one round-trip for the whole batch.
   *  3. Increment every affected `click_count` with one `UPDATE ... FROM unnest(...)`.
   */
  async insertBatch(events: ClickEventRecord[]): Promise<number> {
    if (events.length === 0) return 0;
    const linkIds = [...new Set(events.map((event) => event.shortUrlId))];

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.shortUrl.findMany({
        where: { id: { in: linkIds } },
        select: { id: true },
      });
      const validIds = new Set(existing.map((row) => row.id));
      const rows = events.filter((event) => validIds.has(event.shortUrlId));
      if (rows.length === 0) return 0;

      await tx.clickEvent.createMany({ data: rows });

      const counts = new Map<string, number>();
      for (const row of rows) counts.set(row.shortUrlId, (counts.get(row.shortUrlId) ?? 0) + 1);
      await tx.$executeRaw`
        UPDATE short_urls AS s
        SET click_count = s.click_count + v.n
        FROM unnest(${[...counts.keys()]}::uuid[], ${[...counts.values()]}::int[]) AS v(id, n)
        WHERE s.id = v.id`;

      return rows.length;
    });
  }
}
