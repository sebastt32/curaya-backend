import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../shared/prisma/prisma.service.js';

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  specialties(): Promise<{ id: number; name: string }[]> {
    return this.prisma.specialty.findMany({
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    });
  }

  categories(): Promise<{ id: number; name: string; slug: string }[]> {
    return this.prisma.serviceCategory.findMany({
      select: { id: true, name: true, slug: true },
      orderBy: { id: 'asc' },
    });
  }
}
