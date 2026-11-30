import { AppError } from '../../shared/errors/app-error.js';
import { SearchService } from './search.service.js';

const professional = {
  id: 'p1',
  city: 'Bogotá',
  isVerified: true,
  photoUrl: null,
  bio: 'Bio',
  licenseNumber: 'RM-1',
  specialty: { id: 3, name: 'Fisioterapia' },
  user: { firstName: 'Pedro', lastName: 'Pérez', isActive: true },
};
const serviceRow = (id: string) => ({
  id,
  title: `Servicio ${id}`,
  description: 'Descripción suficientemente larga',
  priceCop: 50000,
  durationMin: 30,
  modality: 'in_person' as const,
  isActive: true,
  categoryId: 1,
  category: { id: 1, name: 'Consulta general', slug: 'consulta-general' },
  professional,
});

function setup() {
  const prisma = {
    $queryRaw: vi.fn(),
    service: { findMany: vi.fn(), findFirst: vi.fn() },
    professional: { findFirst: vi.fn() },
  };
  const ratings = {
    forProfessional: vi.fn().mockResolvedValue({ average: 4.5, count: 2 }),
    forProfessionals: vi.fn(),
  };
  return {
    service: new SearchService(prisma as any, ratings as any),
    prisma,
    ratings,
  };
}

describe('SearchService.search', () => {
  it('keeps the SQL ranking order and returns ServiceListItem pages', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw
      .mockResolvedValueOnce([
        { id: 's2', rating_avg: 4.666, rating_count: 3 },
        { id: 's1', rating_avg: null, rating_count: 0 },
      ])
      .mockResolvedValueOnce([{ total: 7 }]);
    prisma.service.findMany.mockResolvedValue([
      serviceRow('s1'),
      serviceRow('s2'),
    ]);

    const page = await service.search({
      page: 1,
      pageSize: 2,
      sort: 'relevance',
    });

    expect(page.total).toBe(7);
    expect(page.items.map((i) => i.id)).toEqual(['s2', 's1']);
    expect(page.items[0]).toEqual({
      id: 's2',
      title: 'Servicio s2',
      description: 'Descripción suficientemente larga',
      priceCop: 50000,
      durationMin: 30,
      modality: 'in_person',
      isActive: true,
      category: { id: 1, name: 'Consulta general', slug: 'consulta-general' },
      professional: {
        id: 'p1',
        firstName: 'Pedro',
        lastName: 'Pérez',
        city: 'Bogotá',
        specialty: { id: 3, name: 'Fisioterapia' },
        isVerified: true,
        photoUrl: null,
        rating: { average: 4.7, count: 3 },
      },
    });
    expect(page.items[0]).not.toHaveProperty('categoryId');
    expect(page.items[1].professional.rating).toEqual({
      average: null,
      count: 0,
    });
  });

  it('skips the detail query when nothing matches', async () => {
    const { service, prisma } = setup();
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ total: 0 }]);
    await expect(
      service.search({ page: 1, pageSize: 20, sort: 'relevance' }),
    ).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    });
    expect(prisma.service.findMany).not.toHaveBeenCalled();
  });
});

describe('SearchService detail views', () => {
  it('returns NOT_FOUND for an inactive service or inactive professional', async () => {
    const { service, prisma } = setup();
    prisma.service.findFirst.mockResolvedValue(null);
    const error = (await service.getService('s1').catch((e) => e)) as AppError;
    expect(error.code).toBe('NOT_FOUND');
    expect(prisma.service.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 's1',
          isActive: true,
          professional: { user: { isActive: true } },
        },
      }),
    );
  });

  it('builds the public professional profile with approved credentials and active services only', async () => {
    const { service, prisma } = setup();
    prisma.professional.findFirst.mockResolvedValue({
      ...professional,
      credentials: [
        {
          id: 'c1',
          type: 'degree',
          title: 'T',
          institution: 'I',
          issuedYear: 2010,
          status: 'approved',
          filePath: 'secret/path.pdf',
          rejectionReason: null,
          createdAt: new Date(),
        },
      ],
      services: [serviceRow('s1')],
    });

    const result = await service.getProfessional('p1');

    expect(prisma.professional.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1', user: { isActive: true } },
        include: expect.objectContaining({
          credentials: expect.objectContaining({
            where: { status: 'approved' },
          }),
          services: expect.objectContaining({ where: { isActive: true } }),
        }),
      }),
    );
    expect(result).toMatchObject({
      id: 'p1',
      bio: 'Bio',
      licenseNumber: 'RM-1',
      rating: { average: 4.5, count: 2 },
      credentials: [
        {
          id: 'c1',
          type: 'degree',
          title: 'T',
          institution: 'I',
          issuedYear: 2010,
        },
      ],
      services: [expect.objectContaining({ id: 's1', categoryId: 1 })],
    });
    expect(JSON.stringify(result)).not.toContain('secret/path.pdf');
    expect(result.credentials[0]).not.toHaveProperty('status');
  });

  it('answers NOT_FOUND for an unknown professional', async () => {
    const { service, prisma } = setup();
    prisma.professional.findFirst.mockResolvedValue(null);
    await expect(service.getProfessional('nope')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});
