import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClickEventWorker } from '../../src/workers/click-event-worker.js';
import {
  createTestContext,
  registerUser,
  resetState,
  type TestContext,
} from '../helpers/test-app.js';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

describe('Asynchronous analytics pipeline', () => {
  let ctx: TestContext;
  let worker: ClickEventWorker;
  let token: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => {
    await resetState(ctx.container);
    worker = ctx.container.createClickWorker();
    ({ token } = await registerUser(ctx));
  });

  const auth = () => ({ Authorization: `Bearer ${token}` });

  async function createLink(targetUrl = 'https://example.com') {
    const response = await ctx.http
      .post('/api/v1/links')
      .set(auth())
      .send({ targetUrl })
      .expect(201);
    return response.body.link as { id: string; code: string };
  }

  async function drainQueue(expected: number) {
    // Wait until the fire-and-forget XADDs landed, then process them in one batch.
    await vi.waitFor(async () => {
      expect(await ctx.container.redis.xlen('test:clicks')).toBe(expected);
    });
    await worker.processOnce(50);
  }

  it('moves clicks from Redis Streams to PostgreSQL in a batch and acknowledges them', async () => {
    const link = await createLink();

    await ctx.http
      .get(`/${link.code}`)
      .set('User-Agent', CHROME_WINDOWS)
      .set('X-Forwarded-For', '198.51.100.1')
      .set('Referer', 'https://www.google.com/search?q=pulse')
      .set('CF-IPCountry', 'ES')
      .expect(302);
    await ctx.http
      .get(`/${link.code}`)
      .set('User-Agent', CHROME_WINDOWS)
      .set('X-Forwarded-For', '198.51.100.1')
      .expect(302);
    await ctx.http
      .get(`/${link.code}`)
      .set('User-Agent', SAFARI_IPHONE)
      .set('X-Forwarded-For', '203.0.113.7')
      .set('Referer', 'https://t.co/xyz')
      .expect(302);

    await drainQueue(3);

    const rows = await ctx.container.prisma.clickEvent.findMany({ orderBy: { id: 'asc' } });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      browser: 'Chrome',
      os: 'Windows',
      deviceType: 'desktop',
      referrer: 'google.com',
      country: 'ES',
    });
    expect(rows[2]).toMatchObject({
      browser: 'Safari',
      os: 'iOS',
      referrer: 'x.com',
      country: 'ZZ',
    });

    const stored = await ctx.container.prisma.shortUrl.findUniqueOrThrow({
      where: { id: link.id },
    });
    expect(stored.clickCount).toBe(3);

    // Acknowledged messages are removed from the stream and the pending list.
    expect(await ctx.container.redis.xlen('test:clicks')).toBe(0);
    const pending = (await ctx.container.redis.xpending('test:clicks', 'click-writers')) as [
      number,
    ];
    expect(pending[0]).toBe(0);
  });

  it('serves KPIs, a gap-filled time series and breakdowns for a link', async () => {
    const link = await createLink();
    const visits = [
      { ua: CHROME_WINDOWS, ip: '198.51.100.1', ref: 'https://www.google.com/' },
      { ua: CHROME_WINDOWS, ip: '198.51.100.1', ref: 'https://www.google.com/' },
      { ua: SAFARI_IPHONE, ip: '203.0.113.7', ref: 'https://www.linkedin.com/feed' },
      { ua: SAFARI_IPHONE, ip: '192.0.2.50', ref: '' },
    ];
    for (const visit of visits) {
      const request = ctx.http
        .get(`/${link.code}`)
        .set('User-Agent', visit.ua)
        .set('X-Forwarded-For', visit.ip);
      if (visit.ref) request.set('Referer', visit.ref);
      await request.expect(302);
    }
    await drainQueue(4);

    const response = await ctx.http
      .get(`/api/v1/links/${link.id}/analytics?range=7d`)
      .set(auth())
      .expect(200);
    const report = response.body;

    expect(report.summary).toEqual({ clicks: 4, uniqueVisitors: 3 });
    expect(report.range.granularity).toBe('day');
    expect(report.timeseries).toHaveLength(7);
    expect(report.timeseries.at(-1)).toMatchObject({ clicks: 4, uniqueVisitors: 3 });
    expect(report.timeseries[0]).toMatchObject({ clicks: 0, uniqueVisitors: 0 });
    expect(report.breakdowns.browsers).toEqual([
      { label: 'Chrome', clicks: 2 },
      { label: 'Safari', clicks: 2 },
    ]);
    expect(report.breakdowns.devices).toEqual([
      { label: 'desktop', clicks: 2 },
      { label: 'mobile', clicks: 2 },
    ]);
    expect(report.breakdowns.referrers).toEqual([
      { label: 'google.com', clicks: 2 },
      { label: 'Direct', clicks: 1 },
      { label: 'linkedin.com', clicks: 1 },
    ]);

    const hourly = await ctx.http
      .get(`/api/v1/links/${link.id}/analytics?range=24h`)
      .set(auth())
      .expect(200);
    expect(hourly.body.timeseries).toHaveLength(24);
    expect(hourly.body.timeseries.at(-1).clicks).toBe(4);
  });

  it('aggregates every link of the account in the overview', async () => {
    const first = await createLink('https://example.com/1');
    const second = await createLink('https://example.com/2');
    await ctx.http.get(`/${first.code}`).expect(302);
    await ctx.http.get(`/${second.code}`).expect(302);
    await ctx.http.get(`/${second.code}`).expect(302);
    await drainQueue(3);

    const response = await ctx.http
      .get('/api/v1/analytics/overview?range=14d')
      .set(auth())
      .expect(200);
    expect(response.body.summary.clicks).toBe(3);
    expect(response.body.timeseries).toHaveLength(14);
    expect(response.body.topLinks.map((link: { code: string }) => link.code)).toEqual([
      second.code,
      first.code,
    ]);
  });

  it('protects analytics of links owned by other users', async () => {
    const link = await createLink();
    const other = await registerUser(ctx, 'other@example.com');
    await ctx.http
      .get(`/api/v1/links/${link.id}/analytics`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);
    await ctx.http.get(`/api/v1/links/${link.id}/analytics?range=1y`).set(auth()).expect(400);
  });
});
