import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { toUserDto, UserDto, userWithProfessional } from './user.presenter.js';
import type { UpdateMeInput } from './users.schemas.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getMe(userId: string): Promise<UserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: userWithProfessional,
    });
    if (!user || !user.isActive) throw new AppError('UNAUTHORIZED');
    return toUserDto(user);
  }

  async updateMe(
    userId: string,
    input: UpdateMeInput,
    ip?: string,
  ): Promise<UserDto> {
    const data = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as UpdateMeInput;
    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
      include: userWithProfessional,
    });
    await this.audit.record({
      action: 'user.profile_update',
      entity: 'user',
      entityId: userId,
      userId,
      ip,
      metadata: { fields: Object.keys(data) },
    });
    return toUserDto(user);
  }

  async setPushToken(userId: string, token: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: { expoPushToken: token },
    });
  }
}
