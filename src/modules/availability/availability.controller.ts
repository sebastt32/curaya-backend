import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  availabilitySchema,
  type AvailabilityBlock,
} from './availability.schemas.js';
import { AvailabilityService } from './availability.service.js';

@ApiTags('professional availability')
@ApiBearerAuth()
@Roles('professional')
@Controller('professionals/me/availability')
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  @Get()
  @ApiOperation({
    summary: 'My weekly availability (weekday 1 = Monday, Bogota times)',
  })
  get(@CurrentUser() user: AuthUser) {
    return this.availability.getMine(user.id);
  }

  @Put()
  @ApiOperation({ summary: 'Replace my weekly availability' })
  replace(
    @CurrentUser() user: AuthUser,
    @Body({ schema: availabilitySchema }) body: AvailabilityBlock[],
  ) {
    return this.availability.replaceMine(user.id, body);
  }
}
