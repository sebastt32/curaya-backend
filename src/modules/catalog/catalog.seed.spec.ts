import {
  CATEGORIES,
  seedAdmin,
  seedCatalog,
  SPECIALTIES,
} from './catalog.seed.js';

function prismaMock() {
  return {
    specialty: { upsert: vi.fn() },
    serviceCategory: { upsert: vi.fn() },
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  };
}

describe('seedCatalog', () => {
  it('upserts the 10 specialties and 8 categories of the contract', async () => {
    const prisma = prismaMock();
    await seedCatalog(prisma as any);
    expect(prisma.specialty.upsert).toHaveBeenCalledTimes(10);
    expect(prisma.serviceCategory.upsert).toHaveBeenCalledTimes(8);
    expect(SPECIALTIES).toContain('Terapia respiratoria');
    expect(prisma.serviceCategory.upsert).toHaveBeenCalledWith({
      where: { slug: 'adulto-mayor' },
      update: { name: 'Cuidado del adulto mayor' },
      create: { name: 'Cuidado del adulto mayor', slug: 'adulto-mayor' },
    });
    expect(CATEGORIES.map((c) => c.slug)).toEqual([
      'consulta-general',
      'enfermeria',
      'terapia-fisica',
      'salud-mental',
      'nutricion',
      'salud-oral',
      'toma-de-muestras',
      'adulto-mayor',
    ]);
  });
});

describe('seedAdmin', () => {
  const hasher = { hash: vi.fn().mockResolvedValue('hashed') };

  it('skips without ADMIN_EMAIL / ADMIN_PASSWORD', async () => {
    await expect(
      seedAdmin(prismaMock() as any, undefined, 'x', hasher as any),
    ).resolves.toBe('skipped');
  });

  it('creates the admin with a hashed password', async () => {
    const prisma = prismaMock();
    prisma.user.findUnique.mockResolvedValue(null);
    await expect(
      seedAdmin(
        prisma as any,
        ' Admin@CuraYa.co ',
        'supersecret123',
        hasher as any,
      ),
    ).resolves.toBe('created');
    expect(prisma.user.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        email: 'admin@curaya.co',
        passwordHash: 'hashed',
        role: 'admin',
      }),
    });
  });

  it('is idempotent and never resets an existing password', async () => {
    const prisma = prismaMock();
    prisma.user.findUnique.mockResolvedValue({ id: 'a1' });
    await expect(
      seedAdmin(
        prisma as any,
        'admin@curaya.co',
        'otherpassword1',
        hasher as any,
      ),
    ).resolves.toBe('exists');
    expect(prisma.user.create).not.toHaveBeenCalled();
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { role: 'admin', isActive: true },
    });
  });
});
