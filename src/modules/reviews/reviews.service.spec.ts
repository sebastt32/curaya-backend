import { ReviewsService } from './reviews.service.js';

const NOW = new Date('2026-12-01T10:00:00Z');

function setup() {
  const prisma: any = {
    professional: { findFirst: vi.fn() },
    review: { findMany: vi.fn(), count: vi.fn(), create: vi.fn() },
    booking: { findUnique: vi.fn() },
  };
  const audit = { record: vi.fn() };
  return { service: new ReviewsService(prisma, audit as any), prisma, audit };
}

describe('ReviewsService.listForProfessional', () => {
  it('pages reviews newest first with the client first name', async () => {
    const { service, prisma } = setup();
    prisma.professional.findFirst.mockResolvedValue({ id: 'p1' });
    prisma.review.findMany.mockResolvedValue([
      {
        id: 'r1',
        rating: 5,
        comment: 'Excelente',
        createdAt: NOW,
        booking: { client: { firstName: 'Carla' } },
      },
    ]);
    prisma.review.count.mockResolvedValue(1);

    const page = await service.listForProfessional('p1', {
      page: 2,
      pageSize: 10,
    });

    expect(prisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { professionalId: 'p1' },
        orderBy: { createdAt: 'desc' },
        skip: 10,
        take: 10,
      }),
    );
    expect(page).toEqual({
      items: [
        {
          id: 'r1',
          rating: 5,
          comment: 'Excelente',
          clientFirstName: 'Carla',
          createdAt: NOW.toISOString(),
        },
      ],
      total: 1,
      page: 2,
      pageSize: 10,
    });
  });

  it('answers NOT_FOUND for an unknown professional', async () => {
    const { service, prisma } = setup();
    prisma.professional.findFirst.mockResolvedValue(null);
    await expect(
      service.listForProfessional('x', { page: 1, pageSize: 20 }),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('ReviewsService.create', () => {
  const booking = {
    id: 'b1',
    clientId: 'c1',
    professionalId: 'p1',
    status: 'completed',
    review: null,
  };
  const client = { id: 'c1', role: 'client' as const };
  const codeOf = (p: Promise<unknown>) =>
    p.then(
      () => 'resolved',
      (e: { code: string }) => e.code,
    );

  it('creates the review for the owner of a completed booking and audits it', async () => {
    const { service, prisma, audit } = setup();
    prisma.booking.findUnique.mockResolvedValue(booking);
    prisma.review.create.mockResolvedValue({
      id: 'r1',
      rating: 4,
      comment: 'Muy bien',
      createdAt: NOW,
      booking: { client: { firstName: 'Carla' } },
    });

    const result = await service.create(client, 'b1', {
      rating: 4,
      comment: 'Muy bien',
    });

    expect(prisma.review.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          bookingId: 'b1',
          professionalId: 'p1',
          rating: 4,
          comment: 'Muy bien',
        },
      }),
    );
    expect(result).toEqual({
      id: 'r1',
      rating: 4,
      comment: 'Muy bien',
      clientFirstName: 'Carla',
      createdAt: NOW.toISOString(),
    });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'review.create',
        entityId: 'r1',
        userId: 'c1',
      }),
    );
  });

  it.each(['scheduled', 'confirmed', 'cancelled', 'no_show'])(
    'fails with REVIEW_NOT_ALLOWED when the booking is %s',
    async (status) => {
      const { service, prisma } = setup();
      prisma.booking.findUnique.mockResolvedValue({ ...booking, status });
      expect(await codeOf(service.create(client, 'b1', { rating: 5 }))).toBe(
        'REVIEW_NOT_ALLOWED',
      );
      expect(prisma.review.create).not.toHaveBeenCalled();
    },
  );

  it('fails with ALREADY_REVIEWED on a second attempt (also under a race)', async () => {
    const { service, prisma } = setup();
    prisma.booking.findUnique.mockResolvedValue({
      ...booking,
      review: { id: 'r0' },
    });
    expect(await codeOf(service.create(client, 'b1', { rating: 5 }))).toBe(
      'ALREADY_REVIEWED',
    );
    prisma.booking.findUnique.mockResolvedValue(booking);
    prisma.review.create.mockRejectedValue(
      Object.assign(new Error('dup'), { code: 'P2002' }),
    );
    expect(await codeOf(service.create(client, 'b1', { rating: 5 }))).toBe(
      'ALREADY_REVIEWED',
    );
  });

  it('forbids clients that do not own the booking and answers NOT_FOUND for unknown bookings', async () => {
    const { service, prisma } = setup();
    prisma.booking.findUnique.mockResolvedValue(booking);
    expect(
      await codeOf(
        service.create({ id: 'other', role: 'client' }, 'b1', { rating: 5 }),
      ),
    ).toBe('FORBIDDEN');
    prisma.booking.findUnique.mockResolvedValue(null);
    expect(await codeOf(service.create(client, 'b1', { rating: 5 }))).toBe(
      'NOT_FOUND',
    );
  });
});
