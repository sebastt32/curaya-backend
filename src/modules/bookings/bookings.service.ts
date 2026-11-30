import { Injectable, Logger } from '@nestjs/common';
import type { BookingStatus } from '../../generated/prisma/enums.js';
import { AppError } from '../../shared/errors/app-error.js';
import {
  isExclusionViolation,
  isRetryableTransactionError,
} from '../../shared/errors/db-errors.js';
import { Page, skipTake, toPage } from '../../shared/http/pagination.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import {
  addDays,
  bogotaDateOf,
  bogotaToUtc,
} from '../../shared/time/bogota.js';
import { Clock } from '../../shared/time/clock.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { AvailabilityService } from '../availability/availability.service.js';
import {
  EventNotifier,
  PushMessage,
} from '../notifications/event-notifier.port.js';
import { bookingPushData } from '../notifications/push-data.js';
import { ReminderScheduler } from '../notifications/reminder-scheduler.port.js';
import { ProfessionalProfileService } from '../professionals/professional-profile.service.js';
import { canTransition } from './booking-transitions.js';
import {
  bookingInclude,
  BookingDto,
  BookingRecord,
  toBookingDto,
} from './booking.presenter.js';
import type {
  ChangeStatusInput,
  CreateBookingInput,
  MyBookingsQuery,
  SlotsQuery,
} from './bookings.schemas.js';
import { planReminders } from './reminder-plan.js';
import { computeSlots } from './slots.js';

const MAX_CREATE_ATTEMPTS = 3;

const STATUS_LABEL: Record<BookingStatus, string> = {
  scheduled: 'agendada',
  confirmed: 'confirmada',
  cancelled: 'cancelada',
  completed: 'completada',
  no_show: 'marcada como inasistencia',
};

@Injectable()
export class BookingsService {
  private readonly logger = new Logger(BookingsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly availability: AvailabilityService,
    private readonly profiles: ProfessionalProfileService,
    private readonly scheduler: ReminderScheduler,
    private readonly notifier: EventNotifier,
    private readonly audit: AuditService,
    private readonly clock: Clock,
  ) {}

  async slots(
    professionalId: string,
    query: SlotsQuery,
  ): Promise<{ startAt: string; endAt: string }[]> {
    const service = await this.findBookableService(
      query.serviceId,
      professionalId,
    );
    const dayStart = bogotaToUtc(query.date, 0);
    const dayEnd = bogotaToUtc(addDays(query.date, 1), 0);
    const [blocks, busy] = await Promise.all([
      this.availability.list(professionalId),
      this.prisma.booking.findMany({
        where: {
          professionalId,
          status: { not: 'cancelled' },
          startAt: { lt: dayEnd },
          endAt: { gt: dayStart },
        },
        select: { startAt: true, endAt: true },
      }),
    ]);
    return computeSlots({
      date: query.date,
      blocks,
      durationMin: service.durationMin,
      now: this.clock.now(),
      busy,
    }).map((s) => ({
      startAt: s.startAt.toISOString(),
      endAt: s.endAt.toISOString(),
    }));
  }

  async create(
    user: AuthUser,
    input: CreateBookingInput,
    ip?: string,
  ): Promise<BookingDto> {
    const service = await this.findBookableService(input.serviceId);
    if (service.modality === 'home_visit' && !input.address) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Los datos enviados no son válidos',
        {
          fields: {
            address: 'La dirección es obligatoria para atención a domicilio',
          },
        },
      );
    }
    const now = this.clock.now();
    // Overlaps with other bookings are left to the database exclusion constraint (SLOT_TAKEN).
    const candidates = computeSlots({
      date: bogotaDateOf(input.startAt),
      blocks: await this.availability.list(service.professionalId),
      durationMin: service.durationMin,
      now,
      busy: [],
    });
    const slot = candidates.find(
      (s) => s.startAt.getTime() === input.startAt.getTime(),
    );
    if (!slot) throw new AppError('SLOT_UNAVAILABLE');

    let created:
      | {
          booking: BookingRecord;
          reminders: { id: string; scheduledFor: Date }[];
        }
      | undefined;
    for (let attempt = 1; !created; attempt++) {
      try {
        created = await this.prisma.$transaction(async (tx) => {
          const booking = await tx.booking.create({
            data: {
              clientId: user.id,
              professionalId: service.professionalId,
              serviceId: service.id,
              startAt: slot.startAt,
              endAt: slot.endAt,
              status: 'scheduled',
              address: input.address ?? null,
              notes: input.notes ?? null,
            },
            include: bookingInclude,
          });
          await tx.bookingStatusHistory.create({
            data: {
              bookingId: booking.id,
              oldStatus: null,
              newStatus: 'scheduled',
              changedById: user.id,
            },
          });
          const plan = planReminders(slot.startAt, now);
          const reminders = plan.length
            ? await tx.reminder.createManyAndReturn({
                data: plan.map((r) => ({
                  bookingId: booking.id,
                  type: r.type,
                  scheduledFor: r.scheduledFor,
                })),
                select: { id: true, scheduledFor: true },
              })
            : [];
          return { booking, reminders };
        });
      } catch (error) {
        if (isExclusionViolation(error)) throw new AppError('SLOT_TAKEN');
        // Concurrent overlapping inserts can deadlock while checking the exclusion
        // constraint; retrying lets the loser see the winner and fail with 23P01.
        if (isRetryableTransactionError(error) && attempt < MAX_CREATE_ATTEMPTS)
          continue;
        if (isRetryableTransactionError(error))
          throw new AppError('SLOT_TAKEN');
        throw error;
      }
    }

    const { booking, reminders } = created;
    // After the commit: enqueue reminders (the sweeper retries if this fails) and notify.
    this.scheduler.schedule(reminders).catch((error: unknown) => {
      this.logger.warn(
        `Reminders for booking ${booking.id} not enqueued: ${String(error)}`,
      );
    });
    this.notify(booking.professional.userId, {
      title: 'Nueva reserva',
      body: `${booking.client.firstName} reservó "${booking.service.title}".`,
      data: bookingPushData(booking.id),
    });
    await this.audit.record({
      action: 'booking.create',
      entity: 'booking',
      entityId: booking.id,
      userId: user.id,
      ip,
    });
    return toBookingDto(booking);
  }

  async listMine(
    user: AuthUser,
    query: MyBookingsQuery,
  ): Promise<Page<BookingDto>> {
    let owner: { clientId: string } | { professionalId: string };
    if (user.role === 'professional') {
      const professionalId = await this.profiles.findProfileId(user.id);
      if (!professionalId) return toPage([], 0, query);
      owner = { professionalId };
    } else {
      owner = { clientId: user.id };
    }
    const now = this.clock.now();
    const where =
      query.scope === 'upcoming'
        ? {
            ...owner,
            startAt: { gte: now },
            status: { not: 'cancelled' as const },
          }
        : {
            ...owner,
            OR: [{ startAt: { lt: now } }, { status: 'cancelled' as const }],
          };
    const [rows, total] = await Promise.all([
      this.prisma.booking.findMany({
        where,
        orderBy: { startAt: query.scope === 'upcoming' ? 'asc' : 'desc' },
        ...skipTake(query),
        include: bookingInclude,
      }),
      this.prisma.booking.count({ where }),
    ]);
    return toPage(rows.map(toBookingDto), total, query);
  }

  async get(user: AuthUser, bookingId: string): Promise<BookingDto> {
    const booking = await this.findBooking(bookingId);
    if (user.role !== 'admin' && !this.participantRole(user, booking))
      throw new AppError('FORBIDDEN');
    return toBookingDto(booking);
  }

  async changeStatus(
    user: AuthUser,
    bookingId: string,
    input: ChangeStatusInput,
    ip?: string,
  ): Promise<BookingDto> {
    const booking = await this.findBooking(bookingId);
    const actor = this.participantRole(user, booking);
    if (!actor) throw new AppError('FORBIDDEN');
    const allowed = canTransition({
      actor,
      from: booking.status,
      to: input.status,
      now: this.clock.now(),
      startAt: booking.startAt,
    });
    if (!allowed) throw new AppError('BOOKING_TRANSITION_INVALID');

    const updated = await this.prisma.$transaction(async (tx) => {
      // Conditional update: a concurrent change makes this one invalid.
      const { count } = await tx.booking.updateMany({
        where: { id: booking.id, status: booking.status },
        data: { status: input.status },
      });
      if (count === 0) throw new AppError('BOOKING_TRANSITION_INVALID');
      await tx.bookingStatusHistory.create({
        data: {
          bookingId: booking.id,
          oldStatus: booking.status,
          newStatus: input.status,
          changedById: user.id,
          comment: input.comment ?? null,
        },
      });
      if (input.status === 'cancelled') {
        await tx.reminder.updateMany({
          where: { bookingId: booking.id, status: 'pending' },
          data: { status: 'skipped' },
        });
      }
      return tx.booking.findUniqueOrThrow({
        where: { id: booking.id },
        include: bookingInclude,
      });
    });

    await this.audit.record({
      action: 'booking.status_change',
      entity: 'booking',
      entityId: booking.id,
      userId: user.id,
      ip,
      metadata: { from: booking.status, to: input.status },
    });
    const otherParty =
      actor === 'client' ? booking.professional.userId : booking.clientId;
    this.notify(otherParty, {
      title: 'Reserva actualizada',
      body: `La reserva de "${booking.service.title}" fue ${STATUS_LABEL[input.status]}.`,
      data: bookingPushData(booking.id),
    });
    return toBookingDto(updated);
  }

  private participantRole(
    user: AuthUser,
    booking: BookingRecord,
  ): 'client' | 'professional' | null {
    if (user.role === 'client' && booking.clientId === user.id) return 'client';
    if (user.role === 'professional' && booking.professional.userId === user.id)
      return 'professional';
    return null;
  }

  private async findBooking(bookingId: string): Promise<BookingRecord> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: bookingInclude,
    });
    if (!booking) throw new AppError('NOT_FOUND', 'Reserva no encontrada');
    return booking;
  }

  private async findBookableService(
    serviceId: string,
    professionalId?: string,
  ) {
    const service = await this.prisma.service.findFirst({
      where: {
        id: serviceId,
        isActive: true,
        ...(professionalId ? { professionalId } : {}),
        professional: { user: { isActive: true } },
      },
    });
    if (!service) throw new AppError('NOT_FOUND', 'Servicio no encontrado');
    return service;
  }

  private notify(userId: string, message: PushMessage): void {
    this.notifier.notifyUser(userId, message).catch((error: unknown) => {
      this.logger.warn(`Push notification failed: ${String(error)}`);
    });
  }
}
