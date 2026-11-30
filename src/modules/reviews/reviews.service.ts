import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import {
  Page,
  Pagination,
  skipTake,
  toPage,
} from '../../shared/http/pagination.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import { isUniqueViolation } from '../../shared/errors/db-errors.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { CreateReviewInput } from './reviews.schemas.js';
import { ReviewDto, reviewInclude, toReviewDto } from './review.presenter.js';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listForProfessional(
    professionalId: string,
    pagination: Pagination,
  ): Promise<Page<ReviewDto>> {
    const professional = await this.prisma.professional.findFirst({
      where: { id: professionalId, user: { isActive: true } },
      select: { id: true },
    });
    if (!professional)
      throw new AppError('NOT_FOUND', 'Profesional no encontrado');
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

  /** One review per completed booking, by the client who owns it. */
  async create(
    user: AuthUser,
    bookingId: string,
    input: CreateReviewInput,
    ip?: string,
  ): Promise<ReviewDto> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        clientId: true,
        professionalId: true,
        status: true,
        review: { select: { id: true } },
      },
    });
    if (!booking) throw new AppError('NOT_FOUND', 'Reserva no encontrada');
    if (booking.clientId !== user.id) throw new AppError('FORBIDDEN');
    if (booking.review) throw new AppError('ALREADY_REVIEWED');
    if (booking.status !== 'completed')
      throw new AppError('REVIEW_NOT_ALLOWED');

    let review;
    try {
      review = await this.prisma.review.create({
        data: {
          bookingId: booking.id,
          professionalId: booking.professionalId,
          rating: input.rating,
          comment: input.comment ?? null,
        },
        include: reviewInclude,
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new AppError('ALREADY_REVIEWED');
      throw error;
    }
    await this.audit.record({
      action: 'review.create',
      entity: 'review',
      entityId: review.id,
      userId: user.id,
      ip,
      metadata: { bookingId: booking.id, rating: input.rating },
    });
    return toReviewDto(review);
  }
}
