import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { paginationSchema, type Pagination } from '../../shared/http/pagination.js';
import { uuidSchema } from '../../shared/http/schemas.js';
import { Public } from '../auth/decorators/public.decorator.js';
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
}
