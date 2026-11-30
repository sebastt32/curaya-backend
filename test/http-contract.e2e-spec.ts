import { getOptionsToken } from '@nestjs/throttler';
import { PrismaService } from '../src/shared/prisma/prisma.service.js';
import { createTestApp, TestApp } from './support/test-app.js';

/** HTTP-level contract checks that need no database. */
describe('HTTP contract (e2e, no database)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp((builder) =>
      builder
        .overrideProvider(PrismaService)
        .useValue({
          ping: vi.fn(),
          specialty: { upsert: vi.fn() },
          serviceCategory: { upsert: vi.fn() },
        })
        .overrideProvider(getOptionsToken())
        .useValue({ throttlers: [{ ttl: 60_000, limit: 2 }] }),
    );
  });

  afterAll(async () => {
    await t?.app.close();
  });

  it('returns NOT_FOUND in the contract shape for unknown routes', async () => {
    const res = await t.http().get('/api/v1/nope').expect(404);
    expect(res.body).toMatchObject({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: expect.any(String),
    });
  });

  it('returns VALIDATION_ERROR with details.fields for an invalid body', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: '' })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.details.fields).toHaveProperty('password');
  });

  it('returns VALIDATION_ERROR for malformed JSON', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/refresh')
      .set('Content-Type', 'application/json')
      .send('{"refreshToken":')
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('rate limits auth endpoints with 429 RATE_LIMITED', async () => {
    const send = () =>
      t.http().post('/api/v1/auth/refresh').send({ refreshToken: 'x' });
    const statuses: number[] = [];
    let last;
    for (let i = 0; i < 4; i++) {
      last = await send();
      statuses.push(last.status);
    }
    expect(statuses).toContain(429);
    const limited = await send();
    expect(limited.body).toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMITED',
    });
  });
});

describe('Auth rate limit shared across /auth endpoints (e2e, no database)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp((builder) =>
      builder
        .overrideProvider(PrismaService)
        .useValue({
          ping: vi.fn(),
          specialty: { upsert: vi.fn() },
          serviceCategory: { upsert: vi.fn() },
        })
        .overrideProvider(getOptionsToken())
        .useValue({ throttlers: [{ ttl: 60_000, limit: 2 }] }),
    );
  });

  afterAll(async () => {
    await t?.app.close();
  });

  it('counts login, register and refresh against one per-IP budget', async () => {
    await t.http().post('/api/v1/auth/login').send({}).expect(400);
    await t.http().post('/api/v1/auth/register').send({}).expect(400);
    const res = await t
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'x' })
      .expect(429);
    expect(res.body.code).toBe('RATE_LIMITED');
  });
});
