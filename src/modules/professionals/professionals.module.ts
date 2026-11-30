import { Global, Module } from '@nestjs/common';
import { ProfessionalProfileService } from './professional-profile.service.js';
import { ProfessionalsMeController } from './professionals-me.controller.js';

@Global()
@Module({
  controllers: [ProfessionalsMeController],
  providers: [ProfessionalProfileService],
  exports: [ProfessionalProfileService],
})
export class ProfessionalsModule {}
