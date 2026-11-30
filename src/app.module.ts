import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { validateEnv } from './config/env.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AvailabilityModule } from './modules/availability/availability.module.js';
import { BookingsModule } from './modules/bookings/bookings.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CredentialsModule } from './modules/credentials/credentials.module.js';
import { JwtAuthGuard } from './modules/auth/guards/jwt-auth.guard.js';
import { RolesGuard } from './modules/auth/guards/roles.guard.js';
import { HealthModule } from './modules/health/health.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { ProfessionalsModule } from './modules/professionals/professionals.module.js';
import { ReviewsModule } from './modules/reviews/reviews.module.js';
import { SearchModule } from './modules/search/search.module.js';
import { ServicesModule } from './modules/services/services.module.js';
import { StorageModule } from './modules/storage/storage.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { AllExceptionsFilter } from './shared/errors/all-exceptions.filter.js';
import { PrismaModule } from './shared/prisma/prisma.module.js';
import { ClockModule } from './shared/time/clock.module.js';
import { SchemaValidationPipe } from './shared/validation/validation.pipe.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    ClockModule,
    AuditModule,
    HealthModule,
    AuthModule,
    UsersModule,
    NotificationsModule.forApi(),
    StorageModule,
    CatalogModule,
    ProfessionalsModule,
    CredentialsModule,
    ServicesModule,
    AvailabilityModule,
    BookingsModule,
    ReviewsModule,
    // Registered after the /professionals/me routes so `me` is not taken as an :id.
    SearchModule,
  ],
  providers: [
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_PIPE, useClass: SchemaValidationPipe },
    // Order matters: authenticate first, then check roles.
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
  ],
})
export class AppModule {}
