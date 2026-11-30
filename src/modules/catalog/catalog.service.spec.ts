import { CatalogService } from './catalog.service.js';

describe('CatalogService', () => {
  it('sorts specialties by name and categories by id', async () => {
    const prisma = {
      specialty: { findMany: vi.fn().mockResolvedValue([]) },
      serviceCategory: { findMany: vi.fn().mockResolvedValue([]) },
    };
    const service = new CatalogService(prisma as any);
    await service.specialties();
    await service.categories();
    expect(prisma.specialty.findMany).toHaveBeenCalledWith({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
    expect(prisma.serviceCategory.findMany).toHaveBeenCalledWith({
      select: { id: true, name: true, slug: true },
      orderBy: { id: 'asc' },
    });
  });
});
