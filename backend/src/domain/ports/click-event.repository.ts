import type { ClickEventRecord } from '../entities.js';

/**
 * Write-side persistence port for click events.
 */
export interface ClickEventRepository {
  /**
   * Inserts a batch of events and increments the denormalized `click_count` of each link, in a
   * single transaction.
   *
   * @param events - Enriched events.
   * @returns Number of rows actually inserted (events of deleted links are discarded).
   */
  insertBatch(events: ClickEventRecord[]): Promise<number>;
}
