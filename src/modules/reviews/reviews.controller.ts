import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  paginationSchema,
  type Pagination,
} from '../../shared/http/pagination.js';
import { uuidSchema } from '../../shared/http/schemas.js';
import type { AuthUser } from '../auth/auth.types.js';
import {
  ClientIp,
  CurrentUser,
} from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  createReviewSchema,
  type CreateReviewInput,
} from './reviews.schemas.js';
import { ReviewsService } from './reviews.service.js';

@ApiTags('reviews')
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @Get('professionals/:id/reviews')
  @ApiOperation({ summary: 'Reviews of a professional, newest first' })
  list(
    @Param('id', { schema: uuidSchema }) id: string,
    @Query({ schema: paginationSchema }) pagination: Pagination,
  ) {
    return this.reviews.listForProfessional(id, pagination);
  }

  @Post('bookings/:id/review')
  @Roles('client')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Review a completed booking (once)' })
  create(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: createReviewSchema }) body: CreateReviewInput,
    @ClientIp() ip?: string,
  ) {
    return this.reviews.create(user, id, body, ip);
  }
}
