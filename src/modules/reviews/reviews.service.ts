import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import { Page, Pagination, skipTake, toPage } from '../../shared/http/pagination.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { ReviewDto, reviewInclude, toReviewDto } from './review.presenter.js';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listForProfessional(professionalId: string, pagination: Pagination): Promise<Page<ReviewDto>> {
    const professional = await this.prisma.professional.findFirst({
      where: { id: professionalId, user: { isActive: true } },
      select: { id: true },
    });
    if (!professional) throw new AppError('NOT_FOUND', 'Profesional no encontrado');
    const where = { professionalId };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        ...skipTake(pagination),
        include: reviewInclude,
      }),
      this.prisma.review.count({ where }),
    ]);
    return toPage(rows.map(toReviewDto), total, pagination);
  }
}
