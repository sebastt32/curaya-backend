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
      { id: 'r1', rating: 5, comment: 'Excelente', createdAt: NOW, booking: { client: { firstName: 'Carla' } } },
    ]);
    prisma.review.count.mockResolvedValue(1);

    const page = await service.listForProfessional('p1', { page: 2, pageSize: 10 });

    expect(prisma.review.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { professionalId: 'p1' }, orderBy: { createdAt: 'desc' }, skip: 10, take: 10 }),
    );
    expect(page).toEqual({
      items: [{ id: 'r1', rating: 5, comment: 'Excelente', clientFirstName: 'Carla', createdAt: NOW.toISOString() }],
      total: 1,
      page: 2,
      pageSize: 10,
    });
  });

  it('answers NOT_FOUND for an unknown professional', async () => {
    const { service, prisma } = setup();
    prisma.professional.findFirst.mockResolvedValue(null);
    await expect(service.listForProfessional('x', { page: 1, pageSize: 20 })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
