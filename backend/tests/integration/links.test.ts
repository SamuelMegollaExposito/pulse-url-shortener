import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestContext,
  registerUser,
  resetState,
  type TestContext,
} from '../helpers/test-app.js';

describe('Links API', () => {
  let ctx: TestContext;
  let token: string;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => {
    await resetState(ctx.container);
    ({ token } = await registerUser(ctx));
  });

  const createLink = (body: Record<string, unknown>, bearer = token) =>
    ctx.http.post('/api/v1/links').set('Authorization', `Bearer ${bearer}`).send(body);

  it('creates a link with a generated 7-character Base62 code', async () => {
    const response = await createLink({ targetUrl: 'https://example.com/a', title: 'Docs' }).expect(
      201,
    );
    const { link } = response.body;
    expect(link.code).toMatch(/^[0-9A-Za-z]{7}$/);
    expect(link.shortUrl).toBe(`http://pulse.test/${link.code}`);
    expect(link).toMatchObject({ isCustom: false, status: 'active', clickCount: 0, title: 'Docs' });
  });

  it('generates distinct, non-sequential codes', async () => {
    const codes: string[] = [];
    for (let index = 0; index < 5; index += 1) {
      const response = await createLink({ targetUrl: `https://example.com/${index}` }).expect(201);
      codes.push(response.body.link.code);
    }
    expect(new Set(codes).size).toBe(5);
    expect([...codes].sort()).not.toEqual(codes);
  });

  it('supports custom slugs and rejects duplicates and reserved words', async () => {
    await createLink({ targetUrl: 'https://example.com', customCode: 'launch-2026' }).expect(201);
    const duplicate = await createLink({
      targetUrl: 'https://example.org',
      customCode: 'launch-2026',
    }).expect(409);
    expect(duplicate.body.error.code).toBe('CODE_TAKEN');

    await createLink({ targetUrl: 'https://example.com', customCode: 'API' }).expect(400);
    await createLink({ targetUrl: 'https://example.com', customCode: 'no spaces' }).expect(400);
  });

  it('validates target URLs and expiry dates', async () => {
    await createLink({ targetUrl: 'ftp://example.com/file' }).expect(400);
    await createLink({ targetUrl: 'not a url' }).expect(400);
    await createLink({ targetUrl: 'http://pulse.test/loop' }).expect(400);
    await createLink({
      targetUrl: 'https://example.com',
      expiresAt: '2000-01-01T00:00:00Z',
    }).expect(400);
  });

  it('lists only the caller links with pagination and search', async () => {
    for (const title of ['Alpha', 'Beta', 'Gamma']) {
      await createLink({ targetUrl: 'https://example.com', title }).expect(201);
    }
    const other = await registerUser(ctx, 'intruder@example.com');
    await createLink({ targetUrl: 'https://example.com', title: 'Foreign' }, other.token);

    const page = await ctx.http
      .get('/api/v1/links?page=1&pageSize=2')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(page.body).toMatchObject({ total: 3, totalPages: 2, page: 1, pageSize: 2 });
    expect(page.body.items.map((item: { title: string }) => item.title)).toEqual(['Gamma', 'Beta']);

    const search = await ctx.http
      .get('/api/v1/links?search=alp')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(search.body.items).toHaveLength(1);
  });

  it('hides links owned by other users behind a 404', async () => {
    const created = await createLink({ targetUrl: 'https://example.com' }).expect(201);
    const other = await registerUser(ctx, 'intruder@example.com');
    await ctx.http
      .get(`/api/v1/links/${created.body.link.id}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);
    await ctx.http
      .delete(`/api/v1/links/${created.body.link.id}`)
      .set('Authorization', `Bearer ${other.token}`)
      .expect(404);
  });

  it('updates, deactivates and deletes a link', async () => {
    const created = await createLink({ targetUrl: 'https://example.com' }).expect(201);
    const id = created.body.link.id as string;

    const updated = await ctx.http
      .patch(`/api/v1/links/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ isActive: false, title: 'Paused campaign' })
      .expect(200);
    expect(updated.body.link).toMatchObject({ isActive: false, status: 'disabled' });

    await ctx.http
      .patch(`/api/v1/links/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(400);

    await ctx.http
      .delete(`/api/v1/links/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(204);
    await ctx.http.get(`/api/v1/links/${id}`).set('Authorization', `Bearer ${token}`).expect(404);
  });
});
