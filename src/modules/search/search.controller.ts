import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { uuidSchema } from '../../shared/http/schemas.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { searchQuerySchema, type SearchQuery } from './search.schemas.js';
import { SearchService } from './search.service.js';

@ApiTags('marketplace')
@Public()
@Controller()
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('services')
  @ApiOperation({
    summary:
      'Search active services (relevance: verified first, then text match, then rating)',
  })
  list(@Query({ schema: searchQuerySchema }) query: SearchQuery) {
    return this.search.search(query);
  }

  @Get('services/:id')
  @ApiOperation({ summary: 'Service detail' })
  getService(@Param('id', { schema: uuidSchema }) id: string) {
    return this.search.getService(id);
  }

  @Get('professionals/:id')
  @ApiOperation({
    summary:
      'Public professional profile with approved credentials and active services',
  })
  getProfessional(@Param('id', { schema: uuidSchema }) id: string) {
    return this.search.getProfessional(id);
  }
}
