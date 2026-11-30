import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../auth/decorators/public.decorator.js';
import { CatalogService } from './catalog.service.js';

@ApiTags('catalog')
@Public()
@Controller()
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get('specialties')
  @ApiOperation({ summary: 'Health specialties, sorted by name' })
  specialties() {
    return this.catalog.specialties();
  }

  @Get('service-categories')
  @ApiOperation({ summary: 'Service categories' })
  categories() {
    return this.catalog.categories();
  }
}
