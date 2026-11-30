import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import {
  ClientIp,
  CurrentUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { ProfessionalProfileService } from './professional-profile.service.js';
import {
  createProfileSchema,
  updateProfileSchema,
  type CreateProfileInput,
  type UpdateProfileInput,
} from './professionals.schemas.js';

@ApiTags('professional profile')
@ApiBearerAuth()
@Roles('professional')
@Controller('professionals/me')
export class ProfessionalsMeController {
  constructor(private readonly profiles: ProfessionalProfileService) {}

  @Post()
  @ApiOperation({ summary: 'Create my professional profile' })
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createProfileSchema }) body: CreateProfileInput,
    @ClientIp() ip?: string,
  ) {
    return this.profiles.create(user.id, body, ip);
  }

  @Get()
  @ApiOperation({ summary: 'My professional profile' })
  get(@CurrentUser() user: AuthUser) {
    return this.profiles.getMine(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update my professional profile' })
  update(
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateProfileSchema }) body: UpdateProfileInput,
    @ClientIp() ip?: string,
  ) {
    return this.profiles.update(user.id, body, ip);
  }
}
