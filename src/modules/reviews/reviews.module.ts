import { Global, Module } from '@nestjs/common';
import { RatingsService } from './ratings.service.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

@Global()
@Module({
  controllers: [ReviewsController],
  providers: [ReviewsService, RatingsService],
  exports: [RatingsService],
})
export class ReviewsModule {}
