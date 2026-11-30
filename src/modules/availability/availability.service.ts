import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { dbDateToTime, timeToDbDate } from '../../shared/time/bogota.js';
import { ProfessionalProfileService } from '../professionals/professional-profile.service.js';
import type { AvailabilityBlock } from './availability.schemas.js';

type ScheduleRow = { weekday: number; startTime: Date; endTime: Date };

export function toBlock(row: ScheduleRow): AvailabilityBlock {
  return {
    weekday: row.weekday,
    startTime: dbDateToTime(row.startTime),
    endTime: dbDateToTime(row.endTime),
  };
}

/** Weekly recurring availability (Bogota local times). */
@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly profiles: ProfessionalProfileService,
  ) {}

  async getMine(userId: string): Promise<AvailabilityBlock[]> {
    const professionalId = await this.profiles.findProfileId(userId);
    if (!professionalId) return [];
    return this.list(professionalId);
  }

  async replaceMine(
    userId: string,
    blocks: AvailabilityBlock[],
  ): Promise<AvailabilityBlock[]> {
    const professionalId = await this.profiles.requireProfileId(userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.availabilitySchedule.deleteMany({ where: { professionalId } });
      if (blocks.length) {
        await tx.availabilitySchedule.createMany({
          data: blocks.map((b) => ({
            professionalId,
            weekday: b.weekday,
            startTime: timeToDbDate(b.startTime),
            endTime: timeToDbDate(b.endTime),
          })),
        });
      }
    });
    return this.list(professionalId);
  }

  async list(professionalId: string): Promise<AvailabilityBlock[]> {
    const rows = await this.prisma.availabilitySchedule.findMany({
      where: { professionalId },
      orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }],
    });
    return rows.map(toBlock);
  }
}
