import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestContext, resetState, type TestContext } from '../helpers/test-app.js';

describe('Authentication API', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => resetState(ctx.container));

  const credentials = { email: 'Ada@Example.com', name: 'Ada', password: 'analytical-engine' };

  it('registers a user, normalizes the e-mail and returns a JWT', async () => {
    const response = await ctx.http.post('/api/v1/auth/register').send(credentials).expect(201);

    expect(response.body.token).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(response.body.user).toMatchObject({ email: 'ada@example.com', name: 'Ada' });
    expect(response.body.user).not.toHaveProperty('passwordHash');
  });

  it('rejects duplicate e-mails with 409', async () => {
    await ctx.http.post('/api/v1/auth/register').send(credentials).expect(201);
    const response = await ctx.http.post('/api/v1/auth/register').send(credentials).expect(409);
    expect(response.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('validates the payload with field-level details', async () => {
    const response = await ctx.http
      .post('/api/v1/auth/register')
      .send({ email: 'nope', password: 'short' })
      .expect(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    const paths = response.body.error.details.map((issue: { path: string }) => issue.path);
    expect(paths).toEqual(expect.arrayContaining(['email', 'name', 'password']));
  });

  it('logs in with valid credentials and exposes the profile', async () => {
    await ctx.http.post('/api/v1/auth/register').send(credentials).expect(201);
    const login = await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: 'ada@example.com', password: credentials.password })
      .expect(200);

    const me = await ctx.http
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.token}`)
      .expect(200);
    expect(me.body.user.email).toBe('ada@example.com');
  });

  it('rejects wrong passwords and unknown accounts with the same 401', async () => {
    await ctx.http.post('/api/v1/auth/register').send(credentials).expect(201);
    const wrong = await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: credentials.email, password: 'wrong-password' })
      .expect(401);
    const unknown = await ctx.http
      .post('/api/v1/auth/login')
      .send({ email: 'ghost@example.com', password: 'whatever-123' })
      .expect(401);
    expect(wrong.body.error).toEqual(unknown.body.error);
  });

  it('requires a valid bearer token on protected routes', async () => {
    await ctx.http.get('/api/v1/auth/me').expect(401);
    const response = await ctx.http
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not.a.jwt')
      .expect(401);
    expect(response.body.error.code).toBe('INVALID_TOKEN');
  });
});
