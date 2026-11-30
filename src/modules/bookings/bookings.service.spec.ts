import { AppError } from '../../shared/errors/app-error.js';
import { BookingsService } from './bookings.service.js';

// Monday 2026-12-07 08:00 Bogota = 13:00 UTC.
const NOW = new Date('2026-12-01T12:00:00Z');
const START = new Date('2026-12-07T13:00:00Z');
const service = {
  id: 's1',
  professionalId: 'p1',
  durationMin: 60,
  modality: 'in_person' as const,
  title: 'Consulta',
  priceCop: 50000,
  professional: { userId: 'proUser' },
};
const record = {
  id: 'b1',
  clientId: 'c1',
  professionalId: 'p1',
  startAt: START,
  endAt: new Date('2026-12-07T14:00:00Z'),
  status: 'scheduled' as const,
  address: null,
  notes: null,
  createdAt: NOW,
  service: {
    id: 's1',
    title: 'Consulta',
    modality: 'in_person' as const,
    priceCop: 50000,
  },
  professional: {
    id: 'p1',
    userId: 'proUser',
    user: { firstName: 'Pedro', lastName: 'Pérez' },
  },
  client: {
    id: 'c1',
    firstName: 'Carla',
    lastName: 'Ríos',
    phoneWhatsapp: '+573001234567',
  },
  review: null,
};

function setup() {
  const prisma: any = {
    service: { findFirst: vi.fn().mockResolvedValue(service) },
    booking: {
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn(),
      create: vi.fn().mockResolvedValue(record),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      updateMany: vi.fn(),
    },
    bookingStatusHistory: { create: vi.fn() },
    reminder: {
      createManyAndReturn: vi.fn().mockResolvedValue([]),
      updateMany: vi.fn(),
    },
  };
  prisma.$transaction = vi.fn((fn: (tx: unknown) => unknown) => fn(prisma));
  const availability = {
    list: vi
      .fn()
      .mockResolvedValue([
        { weekday: 1, startTime: '08:00', endTime: '12:00' },
      ]),
  };
  const profiles = { findProfileId: vi.fn().mockResolvedValue('p1') };
  const scheduler = {
    enabled: true,
    schedule: vi.fn().mockResolvedValue(undefined),
  };
  const notifier = { notifyUser: vi.fn().mockResolvedValue(undefined) };
  const audit = { record: vi.fn() };
  const clock = { now: () => NOW };
  const bookings = new BookingsService(
    prisma,
    availability as any,
    profiles as any,
    scheduler as any,
    notifier as any,
    audit as any,
    clock,
  );
  return {
    bookings,
    prisma,
    availability,
    scheduler,
    notifier,
    audit,
    profiles,
  };
}

const client = { id: 'c1', role: 'client' as const };
const pro = { id: 'proUser', role: 'professional' as const };
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'resolved',
    (e: AppError) => e.code,
  );

describe('BookingsService.slots', () => {
  it('returns ISO slots excluding non-cancelled bookings of that day', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.findMany.mockResolvedValue([
      { startAt: START, endAt: new Date('2026-12-07T14:00:00Z') },
    ]);
    const slots = await bookings.slots('p1', {
      serviceId: 's1',
      date: '2026-12-07',
    });
    expect(slots[0]).toEqual({
      startAt: '2026-12-07T14:00:00.000Z',
      endAt: '2026-12-07T15:00:00.000Z',
    });
    expect(slots).toHaveLength(3);
    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          professionalId: 'p1',
          status: { not: 'cancelled' },
        }),
      }),
    );
  });

  it('answers NOT_FOUND when the service does not belong to the professional or is inactive', async () => {
    const { bookings, prisma } = setup();
    prisma.service.findFirst.mockResolvedValue(null);
    expect(
      await codeOf(
        bookings.slots('p1', { serviceId: 'x', date: '2026-12-07' }),
      ),
    ).toBe('NOT_FOUND');
  });
});

describe('BookingsService.create', () => {
  it('creates a scheduled booking with history and reminders, then enqueues and notifies', async () => {
    const { bookings, prisma, scheduler, notifier, audit } = setup();
    prisma.reminder.createManyAndReturn.mockResolvedValue([
      { id: 'r1', scheduledFor: new Date('2026-12-06T13:00:00Z') },
      { id: 'r2', scheduledFor: new Date('2026-12-07T11:00:00Z') },
    ]);

    const result = await bookings.create(client, {
      serviceId: 's1',
      startAt: START,
      notes: 'Primera vez',
    });

    expect(prisma.booking.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          clientId: 'c1',
          professionalId: 'p1',
          serviceId: 's1',
          startAt: START,
          endAt: new Date('2026-12-07T14:00:00Z'),
          status: 'scheduled',
          address: null,
          notes: 'Primera vez',
        },
      }),
    );
    expect(prisma.bookingStatusHistory.create).toHaveBeenCalledWith({
      data: {
        bookingId: 'b1',
        oldStatus: null,
        newStatus: 'scheduled',
        changedById: 'c1',
      },
    });
    expect(prisma.reminder.createManyAndReturn).toHaveBeenCalledWith({
      data: [
        {
          bookingId: 'b1',
          type: 'h24',
          scheduledFor: new Date('2026-12-06T13:00:00Z'),
        },
        {
          bookingId: 'b1',
          type: 'h2',
          scheduledFor: new Date('2026-12-07T11:00:00Z'),
        },
      ],
      select: { id: true, scheduledFor: true },
    });
    expect(scheduler.schedule).toHaveBeenCalledWith([
      { id: 'r1', scheduledFor: new Date('2026-12-06T13:00:00Z') },
      { id: 'r2', scheduledFor: new Date('2026-12-07T11:00:00Z') },
    ]);
    expect(notifier.notifyUser).toHaveBeenCalledWith(
      'proUser',
      expect.objectContaining({
        data: { bookingId: 'b1', url: '/bookings/b1' },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'booking.create', entityId: 'b1' }),
    );
    expect(result).toMatchObject({
      id: 'b1',
      status: 'scheduled',
      hasReview: false,
      startAt: START.toISOString(),
    });
  });

  it('fails with SLOT_UNAVAILABLE for a start that is not a slot', async () => {
    const { bookings, prisma } = setup();
    for (const startAt of [
      new Date('2026-12-07T13:30:00Z'), // not on the step grid
      new Date('2026-12-08T13:00:00Z'), // Tuesday: no availability
      new Date('2026-12-07T17:00:00Z'), // 12:00 Bogota: block end
      new Date('2027-03-01T13:00:00Z'), // beyond 60 days
    ]) {
      expect(
        await codeOf(bookings.create(client, { serviceId: 's1', startAt })),
      ).toBe('SLOT_UNAVAILABLE');
    }
    expect(prisma.booking.create).not.toHaveBeenCalled();
  });

  it('fails with SLOT_TAKEN when the exclusion constraint rejects the insert', async () => {
    const { bookings, prisma, scheduler } = setup();
    prisma.booking.create.mockRejectedValue(
      Object.assign(
        new Error(
          'conflicting key value violates exclusion constraint "bookings_no_overlap"',
        ),
        {
          code: 'P2010',
          meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
        },
      ),
    );
    expect(
      await codeOf(
        bookings.create(client, { serviceId: 's1', startAt: START }),
      ),
    ).toBe('SLOT_TAKEN');
    expect(scheduler.schedule).not.toHaveBeenCalled();
  });

  it('retries after a deadlock: the retry then sees the overlap and fails with SLOT_TAKEN', async () => {
    const { bookings, prisma } = setup();
    const deadlock = Object.assign(new Error('deadlock detected'), {
      code: 'P2034',
      meta: { driverAdapterError: { cause: { originalCode: '40P01' } } },
    });
    const overlap = Object.assign(new Error('x'), {
      meta: { driverAdapterError: { cause: { originalCode: '23P01' } } },
    });
    prisma.booking.create
      .mockRejectedValueOnce(deadlock)
      .mockRejectedValueOnce(overlap);
    expect(
      await codeOf(
        bookings.create(client, { serviceId: 's1', startAt: START }),
      ),
    ).toBe('SLOT_TAKEN');
    expect(prisma.$transaction).toHaveBeenCalledTimes(2);
  });

  it('retries after a deadlock and succeeds when the other transaction was the one rolled back', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.create.mockRejectedValueOnce(
      Object.assign(new Error('deadlock'), { code: '40P01' }),
    );
    await expect(
      bookings.create(client, { serviceId: 's1', startAt: START }),
    ).resolves.toMatchObject({ id: 'b1' });
  });

  it('requires an address for home visits', async () => {
    const { bookings, prisma } = setup();
    prisma.service.findFirst.mockResolvedValue({
      ...service,
      modality: 'home_visit',
    });
    const error = (await bookings
      .create(client, { serviceId: 's1', startAt: START })
      .catch((e) => e)) as AppError;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual({ fields: { address: expect.any(String) } });
  });

  it('answers NOT_FOUND for an inactive service', async () => {
    const { bookings, prisma } = setup();
    prisma.service.findFirst.mockResolvedValue(null);
    expect(
      await codeOf(
        bookings.create(client, { serviceId: 's1', startAt: START }),
      ),
    ).toBe('NOT_FOUND');
  });

  it('does not fail the booking when enqueueing reminders fails', async () => {
    const { bookings, prisma, scheduler } = setup();
    prisma.reminder.createManyAndReturn.mockResolvedValue([
      { id: 'r1', scheduledFor: new Date('2026-12-06T13:00:00Z') },
    ]);
    scheduler.schedule.mockRejectedValue(new Error('redis down'));
    await expect(
      bookings.create(client, { serviceId: 's1', startAt: START }),
    ).resolves.toMatchObject({ id: 'b1' });
  });
});

describe('BookingsService.listMine', () => {
  it('upcoming for a client: own, not cancelled, from now, ascending', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.count.mockResolvedValue(0);
    await bookings.listMine(client, {
      scope: 'upcoming',
      page: 1,
      pageSize: 20,
    });
    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          clientId: 'c1',
          startAt: { gte: NOW },
          status: { not: 'cancelled' },
        },
        orderBy: { startAt: 'asc' },
      }),
    );
  });

  it('past for a professional: own agenda, everything else, descending', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.count.mockResolvedValue(0);
    await bookings.listMine(pro, { scope: 'past', page: 1, pageSize: 20 });
    expect(prisma.booking.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          professionalId: 'p1',
          OR: [{ startAt: { lt: NOW } }, { status: 'cancelled' }],
        },
        orderBy: { startAt: 'desc' },
      }),
    );
  });

  it('returns an empty page for a professional without profile', async () => {
    const { bookings, profiles } = setup();
    profiles.findProfileId.mockResolvedValue(null);
    await expect(
      bookings.listMine(pro, { scope: 'upcoming', page: 1, pageSize: 20 }),
    ).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
  });
});

describe('BookingsService.get', () => {
  it('allows participants and admins, forbids others', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.findUnique.mockResolvedValue(record);
    await expect(bookings.get(client, 'b1')).resolves.toMatchObject({
      id: 'b1',
    });
    await expect(bookings.get(pro, 'b1')).resolves.toMatchObject({ id: 'b1' });
    await expect(
      bookings.get({ id: 'a', role: 'admin' }, 'b1'),
    ).resolves.toMatchObject({ id: 'b1' });
    expect(
      await codeOf(bookings.get({ id: 'other', role: 'client' }, 'b1')),
    ).toBe('FORBIDDEN');
    prisma.booking.findUnique.mockResolvedValue(null);
    expect(await codeOf(bookings.get(client, 'b1'))).toBe('NOT_FOUND');
  });
});

describe('BookingsService.changeStatus', () => {
  it('applies an allowed transition, writes history, skips reminders on cancel and notifies the other party', async () => {
    const { bookings, prisma, notifier, audit } = setup();
    prisma.booking.findUnique.mockResolvedValue(record);
    prisma.booking.updateMany.mockResolvedValue({ count: 1 });
    prisma.booking.findUniqueOrThrow.mockResolvedValue({
      ...record,
      status: 'cancelled',
    });

    const result = await bookings.changeStatus(client, 'b1', {
      status: 'cancelled',
      comment: 'No puedo',
    });

    expect(result.status).toBe('cancelled');
    expect(prisma.booking.updateMany).toHaveBeenCalledWith({
      where: { id: 'b1', status: 'scheduled' },
      data: { status: 'cancelled' },
    });
    expect(prisma.bookingStatusHistory.create).toHaveBeenCalledWith({
      data: {
        bookingId: 'b1',
        oldStatus: 'scheduled',
        newStatus: 'cancelled',
        changedById: 'c1',
        comment: 'No puedo',
      },
    });
    expect(prisma.reminder.updateMany).toHaveBeenCalledWith({
      where: { bookingId: 'b1', status: 'pending' },
      data: { status: 'skipped' },
    });
    expect(notifier.notifyUser).toHaveBeenCalledWith(
      'proUser',
      expect.objectContaining({
        data: { bookingId: 'b1', url: '/bookings/b1' },
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'booking.status_change',
        metadata: { from: 'scheduled', to: 'cancelled' },
      }),
    );
  });

  it('notifies the client when the professional changes the status', async () => {
    const { bookings, prisma, notifier } = setup();
    prisma.booking.findUnique.mockResolvedValue(record);
    prisma.booking.updateMany.mockResolvedValue({ count: 1 });
    prisma.booking.findUniqueOrThrow.mockResolvedValue({
      ...record,
      status: 'confirmed',
    });
    await bookings.changeStatus(pro, 'b1', { status: 'confirmed' });
    expect(notifier.notifyUser).toHaveBeenCalledWith(
      'c1',
      expect.objectContaining({
        data: { bookingId: 'b1', url: '/bookings/b1' },
      }),
    );
    expect(prisma.reminder.updateMany).not.toHaveBeenCalled();
  });

  it('fails with BOOKING_TRANSITION_INVALID for a forbidden transition', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.findUnique.mockResolvedValue(record);
    expect(
      await codeOf(
        bookings.changeStatus(client, 'b1', { status: 'confirmed' }),
      ),
    ).toBe('BOOKING_TRANSITION_INVALID');
    expect(
      await codeOf(bookings.changeStatus(pro, 'b1', { status: 'completed' })),
    ).toBe('BOOKING_TRANSITION_INVALID');
    expect(prisma.booking.updateMany).not.toHaveBeenCalled();
  });

  it('fails with BOOKING_TRANSITION_INVALID when a concurrent change won', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.findUnique.mockResolvedValue(record);
    prisma.booking.updateMany.mockResolvedValue({ count: 0 });
    expect(
      await codeOf(
        bookings.changeStatus(client, 'b1', { status: 'cancelled' }),
      ),
    ).toBe('BOOKING_TRANSITION_INVALID');
    expect(prisma.bookingStatusHistory.create).not.toHaveBeenCalled();
  });

  it('forbids non-participants (including admins)', async () => {
    const { bookings, prisma } = setup();
    prisma.booking.findUnique.mockResolvedValue(record);
    expect(
      await codeOf(
        bookings.changeStatus({ id: 'x', role: 'client' }, 'b1', {
          status: 'cancelled',
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(
      await codeOf(
        bookings.changeStatus({ id: 'a', role: 'admin' }, 'b1', {
          status: 'cancelled',
        }),
      ),
    ).toBe('FORBIDDEN');
  });
});
