import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { ProfessionalProfileService } from '../professionals/professional-profile.service.js';
import { ServiceDto, toServiceDto } from './service.presenter.js';
import type {
  CreateServiceInput,
  UpdateServiceInput,
} from './services.schemas.js';

/** A professional publishing and managing their own services. */
@Injectable()
export class ServicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfessionalProfileService,
  ) {}

  async listMine(userId: string): Promise<ServiceDto[]> {
    const professionalId = await this.profiles.findProfileId(userId);
    if (!professionalId) return [];
    const services = await this.prisma.service.findMany({
      where: { professionalId },
      orderBy: { createdAt: 'desc' },
    });
    return services.map(toServiceDto);
  }

  async create(userId: string, input: CreateServiceInput): Promise<ServiceDto> {
    const professionalId = await this.profiles.requireProfileId(userId);
    await this.assertCategory(input.categoryId);
    const service = await this.prisma.service.create({
      data: { ...input, professionalId },
    });
    return toServiceDto(service);
  }

  async update(
    userId: string,
    serviceId: string,
    input: UpdateServiceInput,
  ): Promise<ServiceDto> {
    const service = await this.findOwn(userId, serviceId);
    if (input.categoryId !== undefined)
      await this.assertCategory(input.categoryId);
    const data = Object.fromEntries(
      Object.entries(input).filter(([, value]) => value !== undefined),
    ) as UpdateServiceInput;
    const updated = await this.prisma.service.update({
      where: { id: service.id },
      data,
    });
    return toServiceDto(updated);
  }

  /** Soft delete: the service stays for existing bookings but stops being listed. */
  async remove(userId: string, serviceId: string): Promise<void> {
    const service = await this.findOwn(userId, serviceId);
    await this.prisma.service.update({
      where: { id: service.id },
      data: { isActive: false },
    });
  }

  private async findOwn(userId: string, serviceId: string) {
    const professionalId = await this.profiles.requireProfileId(userId);
    const service = await this.prisma.service.findFirst({
      where: { id: serviceId, professionalId },
    });
    if (!service) throw new AppError('NOT_FOUND', 'Servicio no encontrado');
    return service;
  }

  private async assertCategory(categoryId: number): Promise<void> {
    if (
      !(await this.prisma.serviceCategory.findUnique({
        where: { id: categoryId },
      }))
    ) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Los datos enviados no son válidos',
        {
          fields: { categoryId: 'La categoría no existe' },
        },
      );
    }
  }
}
