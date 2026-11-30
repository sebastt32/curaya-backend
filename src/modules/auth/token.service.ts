import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Env } from '../../config/env.js';
import type { UserRole } from '../../generated/prisma/enums.js';
import { AppError } from '../../shared/errors/app-error.js';
import type {
  AccessTokenPayload,
  AuthUser,
  RefreshTokenPayload,
} from './auth.types.js';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

export type TokenPair = { accessToken: string; refreshToken: string };

/** Issues and verifies access (15 min) and refresh (30 days) JWTs with separate secrets. */
@Injectable()
export class TokenService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService<Env, true>,
  ) {
    this.accessSecret = config.get('JWT_ACCESS_SECRET', { infer: true });
    this.refreshSecret = config.get('JWT_REFRESH_SECRET', { infer: true });
  }

  async issue(user: { id: string; role: UserRole }): Promise<TokenPair> {
    const access: AccessTokenPayload = {
      sub: user.id,
      role: user.role,
      typ: 'access',
    };
    const refresh: RefreshTokenPayload = { sub: user.id, typ: 'refresh' };
    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(access, {
        secret: this.accessSecret,
        expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        algorithm: 'HS256',
      }),
      this.jwt.signAsync(refresh, {
        secret: this.refreshSecret,
        expiresIn: REFRESH_TOKEN_TTL_SECONDS,
        algorithm: 'HS256',
        // Unique id so two refreshes in the same second still rotate the token.
        jwtid: crypto.randomUUID(),
      }),
    ]);
    return { accessToken, refreshToken };
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    const payload = await this.verify<AccessTokenPayload>(
      token,
      this.accessSecret,
    );
    if (payload.typ !== 'access' || !payload.sub || !payload.role) {
      throw new AppError('UNAUTHORIZED');
    }
    return { id: payload.sub, role: payload.role };
  }

  async verifyRefreshToken(token: string): Promise<string> {
    const payload = await this.verify<RefreshTokenPayload>(
      token,
      this.refreshSecret,
    );
    if (payload.typ !== 'refresh' || !payload.sub)
      throw new AppError('UNAUTHORIZED');
    return payload.sub;
  }

  private async verify<T extends object>(
    token: string,
    secret: string,
  ): Promise<T> {
    try {
      return await this.jwt.verifyAsync<T>(token, {
        secret,
        algorithms: ['HS256'],
      });
    } catch {
      throw new AppError('UNAUTHORIZED', 'Tu sesión expiró o no es válida');
    }
  }
}
