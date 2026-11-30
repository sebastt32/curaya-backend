import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { uuidSchema } from '../../shared/http/schemas.js';
import type { AuthUser } from '../auth/auth.types.js';
import {
  ClientIp,
  CurrentUser,
} from '../auth/decorators/current-user.decorator.js';
import { Public } from '../auth/decorators/public.decorator.js';
import { Roles } from '../auth/decorators/roles.decorator.js';
import {
  changeStatusSchema,
  createBookingSchema,
  myBookingsQuerySchema,
  slotsQuerySchema,
  type ChangeStatusInput,
  type CreateBookingInput,
  type MyBookingsQuery,
  type SlotsQuery,
} from './bookings.schemas.js';
import { BookingsService } from './bookings.service.js';

@ApiTags('bookings')
@Controller()
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Public()
  @Get('professionals/:id/slots')
  @ApiOperation({
    summary: 'Free slots of a service on a date (Bogota), up to 60 days ahead',
  })
  slots(
    @Param('id', { schema: uuidSchema }) id: string,
    @Query({ schema: slotsQuerySchema }) query: SlotsQuery,
  ) {
    return this.bookings.slots(id, query);
  }

  @Post('bookings')
  @Roles('client')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Book a slot (SLOT_UNAVAILABLE / SLOT_TAKEN)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body({ schema: createBookingSchema }) body: CreateBookingInput,
    @ClientIp() ip?: string,
  ) {
    return this.bookings.create(user, body, ip);
  }

  @Get('bookings/me')
  @Roles('client', 'professional')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'My bookings (client) or my agenda (professional)' })
  listMine(
    @CurrentUser() user: AuthUser,
    @Query({ schema: myBookingsQuerySchema }) query: MyBookingsQuery,
  ) {
    return this.bookings.listMine(user, query);
  }

  @Get('bookings/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Booking detail (participants and admins)' })
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
  ) {
    return this.bookings.get(user, id);
  }

  @Patch('bookings/:id/status')
  @Roles('client', 'professional')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Change the booking status (allowed transitions only)',
  })
  changeStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', { schema: uuidSchema }) id: string,
    @Body({ schema: changeStatusSchema }) body: ChangeStatusInput,
    @ClientIp() ip?: string,
  ) {
    return this.bookings.changeStatus(user, id, body, ip);
  }
}
