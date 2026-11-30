import { Body, Controller, Get, HttpCode, Patch, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthUser } from '../auth/auth.types.js';
import {
  ClientIp,
  CurrentUser,
} from '../auth/decorators/current-user.decorator.js';
import {
  pushTokenSchema,
  updateMeSchema,
  type UpdateMeInput,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

@ApiTags('me')
@ApiBearerAuth()
@Controller('me')
export class MeController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @ApiOperation({ summary: 'Current user' })
  getMe(@CurrentUser() user: AuthUser) {
    return this.users.getMe(user.id);
  }

  @Patch()
  @ApiOperation({ summary: 'Update name, WhatsApp phone and opt-in' })
  updateMe(
    @CurrentUser() user: AuthUser,
    @Body({ schema: updateMeSchema }) body: UpdateMeInput,
    @ClientIp() ip?: string,
  ) {
    return this.users.updateMe(user.id, body, ip);
  }

  @Put('push-token')
  @HttpCode(204)
  @ApiOperation({ summary: 'Register the Expo push token of this device' })
  @ApiNoContentResponse()
  async setPushToken(
    @CurrentUser() user: AuthUser,
    @Body({ schema: pushTokenSchema }) body: { token: string },
  ): Promise<void> {
    await this.users.setPushToken(user.id, body.token);
  }
}
