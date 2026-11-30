import { Module } from '@nestjs/common';
import { AdminCredentialsController } from './admin-credentials.controller.js';
import { CredentialsController } from './credentials.controller.js';
import { CredentialsService } from './credentials.service.js';

@Module({
  controllers: [CredentialsController, AdminCredentialsController],
  providers: [CredentialsService],
})
export class CredentialsModule {}
