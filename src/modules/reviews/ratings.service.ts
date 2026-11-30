import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import {
  RatingDto,
  toRating,
} from '../professionals/professional.presenter.js';

/** Rating aggregates (average, count) per professional. */
@Injectable()
export class RatingsService {
  constructor(private readonly prisma: PrismaService) {}

  async forProfessionals(ids: string[]): Promise<Map<string, RatingDto>> {
    const unique = [...new Set(ids)];
    const result = new Map<string, RatingDto>(
      unique.map((id) => [id, toRating(null, 0)]),
    );
    if (!unique.length) return result;
    const rows = await this.prisma.review.groupBy({
      by: ['professionalId'],
      where: { professionalId: { in: unique } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    for (const row of rows) {
      result.set(
        row.professionalId,
        toRating(row._avg.rating, row._count._all),
      );
    }
    return result;
  }

  async forProfessional(id: string): Promise<RatingDto> {
    return (await this.forProfessionals([id])).get(id)!;
  }
}
