import { isDatabaseReachable, truncateAll } from './support/database.js';
import {
  bearer,
  createTestApp,
  registerUser,
  TestApp,
} from './support/test-app.js';

const hasDb = await isDatabaseReachable();

describe.skipIf(!hasDb)('F1 Identity (e2e, real database)', () => {
  let t: TestApp;

  beforeAll(async () => {
    await truncateAll();
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.app.close();
  });

  it('registers, logs in, refreshes and reads /me', async () => {
    const register = await t
      .http()
      .post('/api/v1/auth/register')
      .send({
        email: '  Laura@Example.com ',
        password: 'secreto123',
        firstName: 'Laura',
        lastName: 'Ríos',
        role: 'client',
        whatsappOptIn: false,
        dataConsent: true,
      })
      .expect(201);
    expect(register.body.user).toEqual({
      id: expect.any(String),
      email: 'laura@example.com',
      role: 'client',
      firstName: 'Laura',
      lastName: 'Ríos',
      phoneWhatsapp: null,
      whatsappOptIn: false,
      professionalId: null,
    });
    const stored = await t.prisma.user.findUniqueOrThrow({
      where: { email: 'laura@example.com' },
    });
    expect(stored.passwordHash).toMatch(/^\$argon2id\$/);
    expect(stored.dataConsentAt).toBeInstanceOf(Date);

    const login = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'LAURA@example.com', password: 'secreto123' })
      .expect(200);
    expect(login.body.accessToken).toEqual(expect.any(String));

    const refreshed = await t
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.body.refreshToken })
      .expect(200);
    expect(refreshed.body.refreshToken).not.toBe(login.body.refreshToken);

    const me = await t
      .http()
      .get('/api/v1/me')
      .set(bearer(refreshed.body.accessToken))
      .expect(200);
    expect(me.body.email).toBe('laura@example.com');

    const actions = (
      await t.prisma.auditLog.findMany({ where: { userId: stored.id } })
    ).map((a) => a.action);
    expect(actions).toEqual(
      expect.arrayContaining(['auth.register', 'auth.login_success']),
    );
  });

  it('rejects a duplicate email with 409 EMAIL_TAKEN', async () => {
    const first = await registerUser(t, 'client');
    const res = await t
      .http()
      .post('/api/v1/auth/register')
      .send({
        email: first.user.email.toUpperCase(),
        password: 'secreto123',
        firstName: 'X',
        lastName: 'Y',
        role: 'client',
        whatsappOptIn: false,
        dataConsent: true,
      })
      .expect(409);
    expect(res.body).toMatchObject({ statusCode: 409, code: 'EMAIL_TAKEN' });
  });

  it('rejects dataConsent=false and role=admin with VALIDATION_ERROR fields', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/register')
      .send({
        email: 'x@example.com',
        password: 'secreto123',
        firstName: 'X',
        lastName: 'Y',
        role: 'admin',
        whatsappOptIn: false,
        dataConsent: false,
      })
      .expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.details.fields)).toEqual(
      expect.arrayContaining(['role', 'dataConsent']),
    );
  });

  it('answers INVALID_CREDENTIALS for wrong password and unknown email, and audits the failure', async () => {
    const user = await registerUser(t, 'client');
    const wrong = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: user.user.email, password: 'incorrecta1' })
      .expect(401);
    const unknown = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: 'nobody@example.com', password: 'incorrecta1' })
      .expect(401);
    expect(wrong.body).toEqual(unknown.body);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    const failures = await t.prisma.auditLog.count({
      where: { action: 'auth.login_failure' },
    });
    expect(failures).toBeGreaterThanOrEqual(2);
  });

  it('rejects inactive users at login', async () => {
    const user = await registerUser(t, 'client');
    await t.prisma.user.update({
      where: { id: user.user.id },
      data: { isActive: false },
    });
    const res = await t
      .http()
      .post('/api/v1/auth/login')
      .send({ email: user.user.email, password: 'secreto123' })
      .expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects an invalid refresh token with UNAUTHORIZED', async () => {
    const res = await t
      .http()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'garbage' })
      .expect(401);
    expect(res.body.code).toBe('UNAUTHORIZED');
  });

  it('updates /me, stores the push token and audits the profile update', async () => {
    const user = await registerUser(t, 'professional');
    const res = await t
      .http()
      .patch('/api/v1/me')
      .set(bearer(user.accessToken))
      .send({ firstName: 'Pedrito', phoneWhatsapp: null, whatsappOptIn: false })
      .expect(200);
    expect(res.body).toMatchObject({
      firstName: 'Pedrito',
      phoneWhatsapp: null,
      whatsappOptIn: false,
      role: 'professional',
    });

    await t
      .http()
      .put('/api/v1/me/push-token')
      .set(bearer(user.accessToken))
      .send({ token: 'ExponentPushToken[xyz]' })
      .expect(204);
    const stored = await t.prisma.user.findUniqueOrThrow({
      where: { id: user.user.id },
    });
    expect(stored.expoPushToken).toBe('ExponentPushToken[xyz]');
    expect(
      await t.prisma.auditLog.count({
        where: { userId: user.user.id, action: 'user.profile_update' },
      }),
    ).toBe(1);
  });

  it('requires a token for /me', async () => {
    const res = await t.http().get('/api/v1/me').expect(401);
    expect(res.body).toMatchObject({ statusCode: 401, code: 'UNAUTHORIZED' });
  });
});
