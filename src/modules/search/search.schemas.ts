import { z } from 'zod';
import { paginationSchema } from '../../shared/http/pagination.js';
import { queryBoolean } from '../../shared/http/schemas.js';
import { MODALITIES } from '../services/services.schemas.js';

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const searchQuerySchema = paginationSchema.extend({
  q: optionalText(100),
  categoryId: z.coerce.number().int().positive().optional(),
  specialtyId: z.coerce.number().int().positive().optional(),
  city: optionalText(80),
  modality: z.enum(MODALITIES).optional(),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  verifiedOnly: queryBoolean.optional(),
  sort: z
    .enum(['relevance', 'price_asc', 'price_desc', 'rating'])
    .default('relevance'),
});
type ParsedSearchQuery = z.infer<typeof searchQuerySchema>;
export type SearchQuery = Omit<ParsedSearchQuery, 'q' | 'city'> & {
  q?: string;
  city?: string;
};
