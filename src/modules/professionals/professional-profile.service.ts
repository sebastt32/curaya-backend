import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import { isUniqueViolation } from '../../shared/errors/db-errors.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import {
  profileInclude,
  ProfessionalProfileDto,
  toProfileDto,
} from './professional.presenter.js';
import type {
  CreateProfileInput,
  UpdateProfileInput,
} from './professionals.schemas.js';

/** The professional's own profile (role=professional). */
@Injectable()
export class ProfessionalProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async create(
    userId: string,
    input: CreateProfileInput,
    ip?: string,
  ): Promise<ProfessionalProfileDto> {
    if (await this.prisma.professional.findUnique({ where: { userId } })) {
      throw new AppError('PROFILE_EXISTS');
    }
    await this.assertSpecialty(input.specialtyId);
    let profile;
    try {
      profile = await this.prisma.professional.create({
        data: {
          userId,
          specialtyId: input.specialtyId,
          licenseNumber: input.licenseNumber,
          city: input.city,
          bio: input.bio ?? null,
        },
        include: profileInclude,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new AppError('PROFILE_EXISTS');
      throw error;
    }
    await this.audit.record({
      action: 'professional.profile_create',
      entity: 'professional',
      entityId: profile.id,
      userId,
      ip,
    });
    return toProfileDto(profile);
  }

  async getMine(userId: string): Promise<ProfessionalProfileDto> {
    const profile = await this.prisma.professional.findUnique({
      where: { userId },
      include: profileInclude,
    });
    if (!profile)
      throw new AppError(
        'NOT_FOUND',
        'Aún no has creado tu perfil profesional',
      );
    return toProfileDto(profile);
  }

  async update(
    userId: string,
    input: UpdateProfileInput,
    ip?: string,
  ): Promise<ProfessionalProfileDto> {
    const current = await this.prisma.professional.findUnique({
      where: { userId },
    });
    if (!current)
      throw new AppError(
        'NOT_FOUND',
        'Aún no has creado tu perfil profesional',
      );
    if (input.specialtyId !== undefined)
      await this.assertSpecialty(input.specialtyId);
    const data = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as UpdateProfileInput;
    const profile = await this.prisma.professional.update({
      where: { id: current.id },
      data,
      include: profileInclude,
    });
    await this.audit.record({
      action: 'professional.profile_update',
      entity: 'professional',
      entityId: current.id,
      userId,
      ip,
      metadata: { fields: Object.keys(data) },
    });
    return toProfileDto(profile);
  }

  /** Professional id of the user, or PROFILE_REQUIRED. */
  async requireProfileId(userId: string): Promise<string> {
    const profile = await this.findProfileId(userId);
    if (!profile) throw new AppError('PROFILE_REQUIRED');
    return profile;
  }

  async findProfileId(userId: string): Promise<string | null> {
    const profile = await this.prisma.professional.findUnique({
      where: { userId },
      select: { id: true },
    });
    return profile?.id ?? null;
  }

  private async assertSpecialty(specialtyId: number): Promise<void> {
    const specialty = await this.prisma.specialty.findUnique({
      where: { id: specialtyId },
    });
    if (!specialty) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Los datos enviados no son válidos',
        {
          fields: { specialtyId: 'La especialidad no existe' },
        },
      );
    }
  }
}
