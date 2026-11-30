import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { uuidSchema } from '../../shared/http/schemas.js';
import type { AuthUser } from '../auth/auth.types.js';
import {
  ClientIp,
  CurrentUser,
} from '../auth/decorators/current-user.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import { MAX_UPLOAD_BYTES } from '../storage/file-type.js';
import {
  CREDENTIAL_TYPES,
  uploadCredentialSchema,
  type UploadCredentialInput,
} from './credentials.schemas.js';
import {
  CredentialsService,
  type UploadedFile as UploadedFileBuffer,
} from './credentials.service.js';

@ApiTags('professional credentials')
@ApiBearerAuth()
@Roles('professional')
@Controller('professionals/me/credentials')
export class CredentialsController {
  constructor(private readonly credentials: CredentialsService) {}

  @Post()
  @ApiOperation({
    summary:
      'Upload a study or certificate (PDF/JPEG/PNG ≤ 5 MB) for verification',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'type', 'title', 'institution', 'issuedYear'],
      properties: {
        file: { type: 'string', format: 'binary' },
        type: { type: 'string', enum: [...CREDENTIAL_TYPES] },
        title: { type: 'string', maxLength: 150 },
        institution: { type: 'string', maxLength: 150 },
        issuedYear: { type: 'integer', minimum: 1950 },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      // Cap text fields too, so a multipart body cannot carry many large fields.
      limits: {
        fileSize: MAX_UPLOAD_BYTES,
        files: 1,
        fields: 10,
        fieldSize: 10_000,
      },
    }),
  )
  upload(
    @CurrentUser() user: AuthUser,
    @Body({ schema: uploadCredentialSchema }) body: UploadCredentialInput,
    @UploadedFile() file: UploadedFileBuffer | undefined,
    @ClientIp() ip?: string,
  ) {
    return this.credentials.upload(user.id, body, file, ip);
  }

  @Get()
  @ApiOperation({ summary: 'My credentials, newest first' })
  list(@CurrentUser() user: AuthUser) {
    return this.credentials.listMine(user.id);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a pending or rejected credential' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @ClientIp() ip?: string,
  ): Promise<void> {
    await this.credentials.deleteMine(user.id, id, ip);
  }
}
