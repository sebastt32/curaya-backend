import { AppError } from '../../shared/errors/app-error.js';
import { AuthService } from './auth.service.js';

const user = {
  id: 'u1',
  email: 'ana@example.com',
  passwordHash: 'hashed',
  role: 'client' as const,
  firstName: 'Ana',
  lastName: 'Gómez',
  phoneWhatsapp: null,
  whatsappOptIn: false,
  isActive: true,
  professional: null,
};

function setup() {
  const prisma = {
    user: { findUnique: vi.fn(), create: vi.fn() },
  };
  const hasher = { hash: vi.fn().mockResolvedValue('hashed'), verify: vi.fn() };
  const tokens = {
    issue: vi.fn().mockResolvedValue({ accessToken: 'at', refreshToken: 'rt' }),
    verifyRefreshToken: vi.fn(),
  };
  const audit = { record: vi.fn() };
  const clock = { now: () => new Date('2026-12-01T10:00:00Z') };
  const service = new AuthService(
    prisma as any,
    hasher as any,
    tokens as any,
    audit as any,
    clock,
  );
  return { service, prisma, hasher, tokens, audit };
}

const registerInput = {
  email: 'ana@example.com',
  password: 'secreto123',
  firstName: 'Ana',
  lastName: 'Gómez',
  role: 'client' as const,
  whatsappOptIn: false,
  dataConsent: true as const,
};

async function expectCode(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
}

describe('AuthService.register', () => {
  it('creates the user with a hashed password and consent timestamp, audits it and returns tokens', async () => {
    const { service, prisma, hasher, audit } = setup();
    prisma.user.create.mockResolvedValue(user);

    const result = await service.register(registerInput, '10.0.0.1');

    expect(hasher.hash).toHaveBeenCalledWith('secreto123');
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          email: 'ana@example.com',
          passwordHash: 'hashed',
          role: 'client',
          phoneWhatsapp: null,
          dataConsentAt: new Date('2026-12-01T10:00:00Z'),
        }),
      }),
    );
    expect(result).toEqual({
      accessToken: 'at',
      refreshToken: 'rt',
      user: {
        id: 'u1',
        email: 'ana@example.com',
        role: 'client',
        firstName: 'Ana',
        lastName: 'Gómez',
        phoneWhatsapp: null,
        whatsappOptIn: false,
        professionalId: null,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.register',
        userId: 'u1',
        ip: '10.0.0.1',
      }),
    );
  });

  it('fails with EMAIL_TAKEN when the email already exists', async () => {
    const { service, prisma } = setup();
    prisma.user.create.mockRejectedValue(
      Object.assign(new Error('unique'), { code: 'P2002' }),
    );
    await expectCode(service.register(registerInput), 'EMAIL_TAKEN');
  });
});

describe('AuthService.login', () => {
  it('returns tokens and audits a successful login', async () => {
    const { service, prisma, hasher, audit } = setup();
    prisma.user.findUnique.mockResolvedValue(user);
    hasher.verify.mockResolvedValue(true);

    const result = await service.login({
      email: 'ana@example.com',
      password: 'secreto123',
    });

    expect(result.user.id).toBe('u1');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.login_success', userId: 'u1' }),
    );
  });

  it('fails with INVALID_CREDENTIALS for an unknown email and audits the failure', async () => {
    const { service, prisma, hasher, audit } = setup();
    prisma.user.findUnique.mockResolvedValue(null);
    hasher.verify.mockResolvedValue(false);
    await expectCode(
      service.login({ email: 'x@y.co', password: 'secreto123' }),
      'INVALID_CREDENTIALS',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.login_failure', userId: null }),
    );
  });

  it('fails with INVALID_CREDENTIALS for a wrong password', async () => {
    const { service, prisma, hasher, audit } = setup();
    prisma.user.findUnique.mockResolvedValue(user);
    hasher.verify.mockResolvedValue(false);
    await expectCode(
      service.login({ email: user.email, password: 'otra1234' }),
      'INVALID_CREDENTIALS',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'auth.login_failure', userId: 'u1' }),
    );
  });

  it('fails with the same INVALID_CREDENTIALS message for an inactive user', async () => {
    const { service, prisma, hasher } = setup();
    prisma.user.findUnique.mockResolvedValue({ ...user, isActive: false });
    hasher.verify.mockResolvedValue(true);
    const error = (await service
      .login({ email: user.email, password: 'secreto123' })
      .catch((e) => e)) as AppError;
    expect(error.code).toBe('INVALID_CREDENTIALS');
    expect(error.message).toBe('Correo o contraseña incorrectos');
  });
});

describe('AuthService.refresh', () => {
  it('rotates tokens for an active user', async () => {
    const { service, prisma, tokens } = setup();
    tokens.verifyRefreshToken.mockResolvedValue('u1');
    prisma.user.findUnique.mockResolvedValue(user);
    const result = await service.refresh('old');
    expect(tokens.issue).toHaveBeenCalledWith({ id: 'u1', role: 'client' });
    expect(result.refreshToken).toBe('rt');
  });

  it('fails with UNAUTHORIZED when the user no longer exists or is inactive', async () => {
    const { service, prisma, tokens } = setup();
    tokens.verifyRefreshToken.mockResolvedValue('u1');
    prisma.user.findUnique.mockResolvedValue({ ...user, isActive: false });
    await expectCode(service.refresh('old'), 'UNAUTHORIZED');
    prisma.user.findUnique.mockResolvedValue(null);
    await expectCode(service.refresh('old'), 'UNAUTHORIZED');
  });
});
