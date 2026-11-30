import { JwtService } from '@nestjs/jwt';
import { AppError } from '../../shared/errors/app-error.js';
import { TokenService } from './token.service.js';

const config = {
  get: (key: string) =>
    ({ JWT_ACCESS_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'r'.repeat(32) })[
      key
    ],
};

describe('TokenService', () => {
  const service = new TokenService(new JwtService({}), config as any);

  it('issues an access token (15 min) and a refresh token (30 days) that verify with their own secret', async () => {
    const { accessToken, refreshToken } = await service.issue({
      id: 'u1',
      role: 'client',
    });
    const jwt = new JwtService({});
    const access = jwt.decode(accessToken);
    const refresh = jwt.decode(refreshToken);
    expect(access.exp - access.iat).toBe(15 * 60);
    expect(refresh.exp - refresh.iat).toBe(30 * 24 * 60 * 60);
    await expect(service.verifyAccessToken(accessToken)).resolves.toEqual({
      id: 'u1',
      role: 'client',
    });
    await expect(service.verifyRefreshToken(refreshToken)).resolves.toBe('u1');
  });

  it('does not accept a refresh token as access token or vice versa', async () => {
    const { accessToken, refreshToken } = await service.issue({
      id: 'u1',
      role: 'client',
    });
    const asAccess = await service
      .verifyAccessToken(refreshToken)
      .catch((e: AppError) => e);
    const asRefresh = await service
      .verifyRefreshToken(accessToken)
      .catch((e: AppError) => e);
    expect((asAccess as AppError).code).toBe('UNAUTHORIZED');
    expect((asRefresh as AppError).code).toBe('UNAUTHORIZED');
  });

  it('rotates refresh tokens even within the same second', async () => {
    const a = await service.issue({ id: 'u1', role: 'client' });
    const b = await service.issue({ id: 'u1', role: 'client' });
    expect(a.refreshToken).not.toBe(b.refreshToken);
  });
});
