import { AppError } from '../../shared/errors/app-error.js';
import { createServiceSchema } from './services.schemas.js';
import { ServicesService } from './services.service.js';

const service = {
  id: 's1',
  professionalId: 'p1',
  categoryId: 2,
  title: 'Curación de heridas',
  description: 'Curación de heridas en casa con materiales incluidos',
  priceCop: 80000,
  durationMin: 45,
  modality: 'home_visit' as const,
  isActive: true,
  createdAt: new Date(),
};
const input = {
  categoryId: 2,
  title: service.title,
  description: service.description,
  priceCop: 80000,
  durationMin: 45,
  modality: 'home_visit' as const,
};

function setup() {
  const prisma = {
    service: {
      findMany: vi.fn(),
      create: vi.fn(),
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    serviceCategory: { findUnique: vi.fn().mockResolvedValue({ id: 2 }) },
  };
  const profiles = {
    requireProfileId: vi.fn().mockResolvedValue('p1'),
    findProfileId: vi.fn().mockResolvedValue('p1'),
  };
  return {
    svc: new ServicesService(prisma as any, profiles as any),
    prisma,
    profiles,
  };
}

const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => 'resolved',
    (e: AppError) => e.code,
  );

describe('createServiceSchema', () => {
  it.each([
    ['title shorter than 5', { title: 'Hola' }],
    ['description shorter than 20', { description: 'corta' }],
    ['negative price', { priceCop: -1 }],
    ['price above 10.000.000', { priceCop: 10_000_001 }],
    ['duration below 10', { durationMin: 5 }],
    ['duration above 480', { durationMin: 485 }],
    ['duration not multiple of 5', { durationMin: 42 }],
    ['unknown modality', { modality: 'online' }],
  ])('rejects %s', (_label, override) => {
    expect(
      createServiceSchema.safeParse({ ...input, ...override }).success,
    ).toBe(false);
  });

  it('accepts the boundaries', () => {
    expect(
      createServiceSchema.safeParse({ ...input, priceCop: 0, durationMin: 10 })
        .success,
    ).toBe(true);
    expect(
      createServiceSchema.safeParse({
        ...input,
        priceCop: 10_000_000,
        durationMin: 480,
      }).success,
    ).toBe(true);
  });
});

describe('ServicesService', () => {
  it('creates a service for the professional', async () => {
    const { svc, prisma } = setup();
    prisma.service.create.mockResolvedValue(service);
    const result = await svc.create('u1', input);
    expect(prisma.service.create).toHaveBeenCalledWith({
      data: { ...input, professionalId: 'p1' },
    });
    expect(result).toEqual({
      id: 's1',
      categoryId: 2,
      title: service.title,
      description: service.description,
      priceCop: 80000,
      durationMin: 45,
      modality: 'home_visit',
      isActive: true,
    });
  });

  it('fails with PROFILE_REQUIRED without profile', async () => {
    const { svc, profiles } = setup();
    profiles.requireProfileId.mockRejectedValue(
      new AppError('PROFILE_REQUIRED'),
    );
    expect(await codeOf(svc.create('u1', input))).toBe('PROFILE_REQUIRED');
  });

  it('rejects an unknown category with VALIDATION_ERROR on categoryId', async () => {
    const { svc, prisma } = setup();
    prisma.serviceCategory.findUnique.mockResolvedValue(null);
    const error = (await svc.create('u1', input).catch((e) => e)) as AppError;
    expect(error.code).toBe('VALIDATION_ERROR');
    expect(error.details).toEqual({
      fields: { categoryId: expect.any(String) },
    });
  });

  it('lists active and inactive services of the professional', async () => {
    const { svc, prisma } = setup();
    prisma.service.findMany.mockResolvedValue([
      service,
      { ...service, id: 's2', isActive: false },
    ]);
    const result = await svc.listMine('u1');
    expect(prisma.service.findMany).toHaveBeenCalledWith({
      where: { professionalId: 'p1' },
      orderBy: { createdAt: 'desc' },
    });
    expect(result.map((s) => s.isActive)).toEqual([true, false]);
  });

  it('updates only own services (NOT_FOUND otherwise)', async () => {
    const { svc, prisma } = setup();
    prisma.service.findFirst.mockResolvedValue(null);
    expect(await codeOf(svc.update('u1', 'other', { priceCop: 1 }))).toBe(
      'NOT_FOUND',
    );
    expect(prisma.service.findFirst).toHaveBeenCalledWith({
      where: { id: 'other', professionalId: 'p1' },
    });

    prisma.service.findFirst.mockResolvedValue(service);
    prisma.service.update.mockResolvedValue({
      ...service,
      priceCop: 1,
      isActive: false,
    });
    const result = await svc.update('u1', 's1', {
      priceCop: 1,
      isActive: false,
    });
    expect(prisma.service.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { priceCop: 1, isActive: false },
    });
    expect(result.isActive).toBe(false);
  });

  it('soft deletes by setting isActive=false', async () => {
    const { svc, prisma } = setup();
    prisma.service.findFirst.mockResolvedValue(service);
    await svc.remove('u1', 's1');
    expect(prisma.service.update).toHaveBeenCalledWith({
      where: { id: 's1' },
      data: { isActive: false },
    });
  });
});
