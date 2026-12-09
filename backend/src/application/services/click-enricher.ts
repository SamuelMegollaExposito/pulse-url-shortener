import type { ClickEventRecord, RawClickEvent } from '../../domain/entities.js';
import { UNKNOWN_COUNTRY } from '../../shared/geo.js';
import { normalizeReferrer } from '../../shared/referrer.js';
import { parseUserAgent } from '../../shared/user-agent.js';

/**
 * Turns a raw queued click into a row for `click_events`.
 *
 * @param raw - Message read from the stream.
 * @returns The enriched record (browser/OS/device parsed, referrer reduced to its host).
 *
 * @description Pure function: trivially unit-testable and safe to run in parallel workers.
 */
export function enrichClick(raw: RawClickEvent): ClickEventRecord {
  const agent = parseUserAgent(raw.userAgent);
  const clickedAt = new Date(raw.clickedAt);
  return {
    shortUrlId: raw.shortUrlId,
    clickedAt: Number.isNaN(clickedAt.getTime()) ? new Date() : clickedAt,
    ipHash: raw.ipHash,
    browser: agent.browser,
    os: agent.os,
    deviceType: agent.deviceType,
    referrer: normalizeReferrer(raw.referrer),
    country: raw.country ?? UNKNOWN_COUNTRY,
  };
}
