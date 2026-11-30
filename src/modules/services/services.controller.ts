import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { uuidSchema } from '../../shared/http/schemas.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  createServiceSchema,
  updateServiceSchema,
  type CreateServiceInput,
  type UpdateServiceInput,
} from './services.schemas.js';
import { ServicesService } from './services.service.js';

@ApiTags('professional services')
@ApiBearerAuth()
@Roles('professional')
@Controller('professionals/me/services')
export class ServicesController {
  constructor(private readonly services: ServicesService) {}

  @Get()
  @ApiOperation({ summary: 'My services (active and inactive)' })
  list(@CurrentUser() user: AuthUser) {
    return this.services.listMine(user.id);
  }

  @Post()
  @ApiOperation({ summary: 'Publish a service' })
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createServiceSchema }) body: CreateServiceInput,
  ) {
    return this.services.create(user.id, body);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit one of my services' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: updateServiceSchema }) body: UpdateServiceInput,
  ) {
    return this.services.update(user.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Deactivate one of my services (soft delete)' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
  ): Promise<void> {
    await this.services.remove(user.id, id);
  }
}
