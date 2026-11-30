import type { UserRole } from '../../generated/prisma/enums.js';

/** Identity attached to the request by the JWT guard. */
export type AuthUser = { id: string; role: UserRole };

export type AccessTokenPayload = { sub: string; role: UserRole; typ: 'access' };
export type RefreshTokenPayload = { sub: string; typ: 'refresh' };
