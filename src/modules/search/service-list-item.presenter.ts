import type { ServiceModality } from '../../generated/prisma/enums.js';
import {
  ProfessionalSummaryDto,
  RatingDto,
  summaryInclude,
  toSummaryDto,
} from '../professionals/professional.presenter.js';

export type CategoryDto = { id: number; name: string; slug: string };

/** Contract `ServiceListItem` = Omit<Service, 'categoryId'> & { category, professional }. */
export type ServiceListItemDto = {
  id: string;
  title: string;
  description: string;
  priceCop: number;
  durationMin: number;
  modality: ServiceModality;
  isActive: boolean;
  category: CategoryDto;
  professional: ProfessionalSummaryDto;
};

export const listItemInclude = {
  category: { select: { id: true, name: true, slug: true } },
  professional: { include: summaryInclude },
} as const;

type ListItemRecord = {
  id: string;
  title: string;
  description: string;
  priceCop: number;
  durationMin: number;
  modality: ServiceModality;
  isActive: boolean;
  category: CategoryDto;
  professional: Parameters<typeof toSummaryDto>[0];
};

export function toListItemDto(
  s: ListItemRecord,
  rating: RatingDto,
): ServiceListItemDto {
  return {
    id: s.id,
    title: s.title,
    description: s.description,
    priceCop: s.priceCop,
    durationMin: s.durationMin,
    modality: s.modality,
    isActive: s.isActive,
    category: {
      id: s.category.id,
      name: s.category.name,
      slug: s.category.slug,
    },
    professional: toSummaryDto(s.professional, rating),
  };
}
