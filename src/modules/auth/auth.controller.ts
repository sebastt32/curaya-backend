import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import {
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import {
  loginSchema,
  refreshSchema,
  registerSchema,
  type LoginInput,
  type RegisterInput,
} from './auth.schemas.js';
import { AuthService } from './auth.service.js';
import { AuthThrottlerGuard } from './guards/auth-throttler.guard.js';
import { ClientIp } from './decorators/current-user.decorator.js';
import { Public } from './decorators/public.decorator.js';

@ApiTags('auth')
@Public()
@UseGuards(AuthThrottlerGuard)
@ApiTooManyRequestsResponse({
  description: 'RATE_LIMITED (10 requests/minute per IP)',
})
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @ApiOperation({
    summary: 'Register a client or professional (requires dataConsent=true)',
  })
  register(
    @Body({ schema: registerSchema }) body: RegisterInput,
    @ClientIp() ip?: string,
  ) {
    return this.auth.register(body, ip);
  }

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Log in with email and password' })
  login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @ClientIp() ip?: string,
  ) {
    return this.auth.login(body, ip);
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the token pair using a refresh token' })
  refresh(@Body({ schema: refreshSchema }) body: { refreshToken: string }) {
    return this.auth.refresh(body.refreshToken);
  }
}
