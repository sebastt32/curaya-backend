import type { ServiceModality } from '../../generated/prisma/enums.js';

/** Contract `Service`. */
export type ServiceDto = {
  id: string;
  categoryId: number;
  title: string;
  description: string;
  priceCop: number;
  durationMin: number;
  modality: ServiceModality;
  isActive: boolean;
};

type ServiceRecord = ServiceDto & Record<string, unknown>;

export function toServiceDto(s: ServiceRecord): ServiceDto {
  return {
    id: s.id,
    categoryId: s.categoryId,
    title: s.title,
    description: s.description,
    priceCop: s.priceCop,
    durationMin: s.durationMin,
    modality: s.modality,
    isActive: s.isActive,
  };
}
