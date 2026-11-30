import { Injectable } from '@nestjs/common';
import { AppError } from '../../shared/errors/app-error.js';
import { Page, toPage } from '../../shared/http/pagination.js';
import { PrismaService } from '../../shared/prisma/prisma.service.js';
import {
  PublicCredentialDto,
  toPublicCredentialDto,
} from '../credentials/credential.presenter.js';
import {
  ProfessionalSummaryDto,
  summaryInclude,
  toRating,
  toSummaryDto,
} from '../professionals/professional.presenter.js';
import { RatingsService } from '../reviews/ratings.service.js';
import { ServiceDto, toServiceDto } from '../services/service.presenter.js';
import { buildSearchQuery, SearchRow } from './search-query.js';
import type { SearchQuery } from './search.schemas.js';
import {
  listItemInclude,
  ServiceListItemDto,
  toListItemDto,
} from './service-list-item.presenter.js';

export type PublicProfessionalDto = ProfessionalSummaryDto & {
  bio: string | null;
  licenseNumber: string;
  credentials: PublicCredentialDto[];
  services: ServiceDto[];
};

/** Public marketplace: search, service detail and professional profile. */
@Injectable()
export class SearchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ratings: RatingsService,
  ) {}

  async search(query: SearchQuery): Promise<Page<ServiceListItemDto>> {
    const { list, count } = buildSearchQuery(query);
    const [rows, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<SearchRow[]>(list),
      this.prisma.$queryRaw<{ total: number }[]>(count),
    ]);
    if (!rows.length) return toPage([], Number(total), query);

    const services = await this.prisma.service.findMany({
      where: { id: { in: rows.map((r) => r.id) } },
      include: listItemInclude,
    });
    const byId = new Map(services.map((s) => [s.id, s]));
    const items = rows.flatMap((row) => {
      const service = byId.get(row.id);
      return service
        ? [toListItemDto(service, toRating(row.rating_avg, row.rating_count))]
        : [];
    });
    return toPage(items, Number(total), query);
  }

  async getService(id: string): Promise<ServiceListItemDto> {
    const service = await this.prisma.service.findFirst({
      where: { id, isActive: true, professional: { user: { isActive: true } } },
      include: listItemInclude,
    });
    if (!service) throw new AppError('NOT_FOUND', 'Servicio no encontrado');
    return toListItemDto(
      service,
      await this.ratings.forProfessional(service.professional.id),
    );
  }

  async getProfessional(id: string): Promise<PublicProfessionalDto> {
    const professional = await this.prisma.professional.findFirst({
      where: { id, user: { isActive: true } },
      include: {
        ...summaryInclude,
        credentials: {
          where: { status: 'approved' },
          orderBy: { issuedYear: 'desc' },
        },
        services: { where: { isActive: true }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!professional)
      throw new AppError('NOT_FOUND', 'Profesional no encontrado');
    const rating = await this.ratings.forProfessional(professional.id);
    return {
      ...toSummaryDto(professional, rating),
      bio: professional.bio,
      licenseNumber: professional.licenseNumber,
      credentials: professional.credentials.map(toPublicCredentialDto),
      services: professional.services.map(toServiceDto),
    };
  }
}
