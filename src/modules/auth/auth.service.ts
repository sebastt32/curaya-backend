import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import { isUniqueViolation } from '../../shared/errors/db-errors.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { Clock } from '../../shared/time/clock.js';
import { AuditService } from '../audit/audit.service.js';
import {
  toUserDto,
  UserDto,
  userWithProfessional,
} from '../users/user.presenter.js';
import type { LoginInput, RegisterInput } from './auth.schemas.js';
import { PasswordHasher } from './password-hasher.js';
import { TokenService } from './token.service.js';

export type AuthResponse = {
  accessToken: string;
  refreshToken: string;
  user: UserDto;
};

// Verified against when the email is unknown so response time does not reveal accounts.
const DUMMY_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$ei5kwZFu/YF6DwEl0nKQTA$0kOuE/lMjyPWTJ9jlZzAUnK9QncPfnV4jH1qi/6r2DE';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async register(input: RegisterInput, ip?: string): Promise<AuthResponse> {
    const passwordHash = await this.hasher.hash(input.password);
    let user;
    try {
      user = await this.prisma.user.create({
        data: {
          email: input.email,
          passwordHash,
          role: input.role,
          firstName: input.firstName,
          lastName: input.lastName,
          phoneWhatsapp: input.phoneWhatsapp ?? null,
          whatsappOptIn: input.whatsappOptIn,
          dataConsentAt: this.clock.now(),
        },
        include: userWithProfessional,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new AppError('EMAIL_TAKEN');
      throw error;
    }
    await this.audit.record({
      action: 'auth.register',
      entity: 'user',
      entityId: user.id,
      userId: user.id,
      ip,
      metadata: { role: user.role, whatsappOptIn: user.whatsappOptIn },
    });
    return this.respond(user);
  }

  async login(input: LoginInput, ip?: string): Promise<AuthResponse> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      include: userWithProfessional,
    });
    const passwordOk = await this.hasher.verify(
      user?.passwordHash ?? DUMMY_HASH,
      input.password,
    );
    if (!user || !passwordOk || !user.isActive) {
      await this.audit.record({
        action: 'auth.login_failure',
        entity: 'user',
        entityId: user?.id ?? null,
        userId: user?.id ?? null,
        ip,
        metadata: {
          reason: !user
            ? 'unknown_email'
            : !passwordOk
              ? 'wrong_password'
              : 'inactive',
        },
      });
      throw new AppError('INVALID_CREDENTIALS');
    }
    await this.audit.record({
      action: 'auth.login_success',
      entity: 'user',
      entityId: user.id,
      userId: user.id,
      ip,
    });
    return this.respond(user);
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const userId = await this.tokens.verifyRefreshToken(refreshToken);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: userWithProfessional,
    });
    if (!user || !user.isActive)
      throw new AppError('UNAUTHORIZED', 'Tu sesión expiró o no es válida');
    return this.respond(user);
  }

  private async respond(
    user: Parameters<typeof toUserDto>[0],
  ): Promise<AuthResponse> {
    const tokens = await this.tokens.issue({ id: user.id, role: user.role });
    return { ...tokens, user: toUserDto(user) };
  }
}
