import { Reflector } from '@nestjs/core';
import { AppError } from '../../../shared/errors/app-error.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { RolesGuard } from './roles.guard.js';

function context(request: Record<string, unknown>) {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as any;
}

function reflectorReturning(value: unknown) {
  return { getAllAndOverride: vi.fn(() => value) } as unknown as Reflector;
}

describe('JwtAuthGuard', () => {
  const tokens = { verifyAccessToken: vi.fn() };

  it('lets @Public() routes through without a token', async () => {
    const guard = new JwtAuthGuard(reflectorReturning(true), tokens as any);
    await expect(guard.canActivate(context({ headers: {} }))).resolves.toBe(
      true,
    );
  });

  it('rejects requests without a bearer token with UNAUTHORIZED', async () => {
    const guard = new JwtAuthGuard(reflectorReturning(false), tokens as any);
    const error = await guard
      .canActivate(context({ headers: {} }))
      .catch((e: AppError) => e);
    expect((error as AppError).code).toBe('UNAUTHORIZED');
  });

  it('attaches the verified user to the request', async () => {
    tokens.verifyAccessToken.mockResolvedValue({ id: 'u1', role: 'client' });
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer abc' },
    };
    const guard = new JwtAuthGuard(reflectorReturning(false), tokens as any);
    await expect(guard.canActivate(context(request))).resolves.toBe(true);
    expect(tokens.verifyAccessToken).toHaveBeenCalledWith('abc');
    expect(request.user).toEqual({ id: 'u1', role: 'client' });
  });
});

describe('RolesGuard', () => {
  it('allows routes without @Roles()', () => {
    expect(
      new RolesGuard(reflectorReturning(undefined)).canActivate(context({})),
    ).toBe(true);
  });

  it('allows a matching role and forbids others with FORBIDDEN', () => {
    const guard = new RolesGuard(reflectorReturning(['admin']));
    expect(
      guard.canActivate(context({ user: { id: 'a', role: 'admin' } })),
    ).toBe(true);
    expect(() =>
      guard.canActivate(context({ user: { id: 'c', role: 'client' } })),
    ).toThrow(AppError);
    try {
      guard.canActivate(context({ user: { id: 'c', role: 'client' } }));
    } catch (e) {
      expect((e as AppError).code).toBe('FORBIDDEN');
    }
  });
});
