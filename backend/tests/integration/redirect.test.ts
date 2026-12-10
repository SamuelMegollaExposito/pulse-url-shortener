import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createTestContext,
  registerUser,
  resetState,
  type TestContext,
} from '../helpers/test-app.js';

describe('Redirect endpoint (GET /:code)', () => {
  let ctx: TestContext;
  let token: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => {
    await resetState(ctx.container);
    ({ token } = await registerUser(ctx));
    vi.restoreAllMocks();
  });

  const createLink = async (body: Record<string, unknown>) => {
    const response = await ctx.http
      .post('/api/v1/links')
      .set('Authorization', `Bearer ${token}`)
      .send(body)
      .expect(201);
    return response.body.link as { id: string; code: string };
  };

  it('redirects with 302 and no-store caching', async () => {
    const link = await createLink({ targetUrl: 'https://example.com/landing?utm=x' });
    const response = await ctx.http.get(`/${link.code}`).expect(302);
    expect(response.headers.location).toBe('https://example.com/landing?utm=x');
    expect(response.headers['cache-control']).toBe('private, no-store');
  });

  it('applies cache-aside: first request hits PostgreSQL, the next ones only Redis', async () => {
    const link = await createLink({ targetUrl: 'https://example.com' });
    const dbLookup = vi.spyOn(ctx.container.shortUrlRepository, 'findByCode');

    const first = await ctx.http.get(`/${link.code}`).expect(302);
    const second = await ctx.http.get(`/${link.code}`).expect(302);
    const third = await ctx.http.get(`/${link.code}`).expect(302);

    expect(first.headers['x-cache']).toBe('MISS');
    expect(second.headers['x-cache']).toBe('HIT');
    expect(third.headers['x-cache']).toBe('HIT');
    expect(dbLookup).toHaveBeenCalledTimes(1);

    const cached = JSON.parse((await ctx.container.redis.get(`url:${link.code}`)) ?? '{}');
    expect(cached).toMatchObject({ id: link.id, targetUrl: 'https://example.com', isActive: true });
    expect(await ctx.container.redis.ttl(`url:${link.code}`)).toBeGreaterThan(0);
  });

  it('invalidates the cached entry when the link is updated', async () => {
    const link = await createLink({ targetUrl: 'https://example.com/v1' });
    await ctx.http.get(`/${link.code}`).expect(302);

    await ctx.http
      .patch(`/api/v1/links/${link.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ targetUrl: 'https://example.com/v2' })
      .expect(200);

    const response = await ctx.http.get(`/${link.code}`).expect(302);
    expect(response.headers.location).toBe('https://example.com/v2');
    expect(response.headers['x-cache']).toBe('MISS');
  });

  it('returns 404 for unknown codes and caches the miss negatively', async () => {
    const dbLookup = vi.spyOn(ctx.container.shortUrlRepository, 'findByCode');
    const response = await ctx.http.get('/doesNotExist').expect(404);
    await ctx.http.get('/doesNotExist').expect(404);

    expect(response.body.error.code).toBe('LINK_NOT_FOUND');
    expect(dbLookup).toHaveBeenCalledTimes(1);
  });

  it('a newly created custom slug is not shadowed by an earlier negative cache entry', async () => {
    await ctx.http.get('/fresh-slug').expect(404);
    await createLink({ targetUrl: 'https://example.com/fresh', customCode: 'fresh-slug' });
    await ctx.http.get('/fresh-slug').expect(302);
  });

  it('returns 410 for disabled and expired links, with an HTML page for browsers', async () => {
    const link = await createLink({ targetUrl: 'https://example.com' });
    await ctx.http
      .patch(`/api/v1/links/${link.id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isActive: false })
      .expect(200);

    const json = await ctx.http.get(`/${link.code}`).expect(410);
    expect(json.body.error.code).toBe('LINK_DISABLED');

    const html = await ctx.http.get(`/${link.code}`).set('Accept', 'text/html').expect(410);
    expect(html.headers['content-type']).toContain('text/html');
    expect(html.text).toContain('Link unavailable');

    const expiring = await createLink({
      targetUrl: 'https://example.com',
      expiresAt: new Date(Date.now() + 1500).toISOString(),
    });
    await ctx.http.get(`/${expiring.code}`).expect(302);
    await new Promise((resolve) => setTimeout(resolve, 1600));
    const expired = await ctx.http.get(`/${expiring.code}`).expect(410);
    expect(expired.body.error.code).toBe('LINK_EXPIRED');
  });

  it('enqueues one analytics event per successful redirect without storing the raw IP', async () => {
    const link = await createLink({ targetUrl: 'https://example.com' });
    await ctx.http.get(`/${link.code}`).set('X-Forwarded-For', '198.51.100.42').expect(302);
    await ctx.http.get(`/${link.code}`).set('X-Forwarded-For', '198.51.100.43').expect(302);
    await ctx.http.get('/unknown-code').expect(404);

    await vi.waitFor(async () => {
      expect(await ctx.container.redis.xlen('test:clicks')).toBe(2);
    });
    const entries = await ctx.container.redis.xrange('test:clicks', '-', '+');
    const payload = entries.map(([, fields]) => fields[1]).join('\n');
    expect(payload).not.toContain('198.51.100');
    expect(payload).toContain(link.id);
  });
});
