import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { uuidSchema } from '../../shared/http/schemas.js';
import type { AuthUser } from '../auth/auth.types.js';
import {
  ClientIp,
  CurrentUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  adminCredentialsQuerySchema,
  reviewCredentialSchema,
  type AdminCredentialsQuery,
  type ReviewCredentialInput,
} from './credentials.schemas.js';
import { CredentialsService } from './credentials.service.js';

@ApiTags('admin')
@ApiBearerAuth()
@Roles('admin')
@Controller('admin/credentials')
export class AdminCredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Get()
  @ApiOperation({
    summary: 'Credentials to review (default status=pending), oldest first',
  })
  list(
    @Query({ schema: adminCredentialsQuerySchema })
    query: AdminCredentialsQuery,
  ) {
    return this.credentials.adminList(query);
  }

  @Get(':id/file-url')
  @ApiOperation({
    summary: 'Signed URL (5 minutes) to view the credential file',
  })
  fileUrl(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @ClientIp() ip?: string,
  ) {
    return this.credentials.adminFileUrl(user.id, id, ip);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Approve or reject a credential; recomputes is_verified',
  })
  review(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: reviewCredentialSchema }) body: ReviewCredentialInput,
    @ClientIp() ip?: string,
  ) {
    return this.credentials.review(user.id, id, body, ip);
  }
}
