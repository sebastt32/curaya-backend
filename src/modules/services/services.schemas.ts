import { z } from 'zod';

export const MODALITIES = ['in_person', 'home_visit', 'telehealth'] as const;

const fields = {
  categoryId: z.number().int().positive(),
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(20).max(2000),
  priceCop: z.number().int().min(0).max(10_000_000),
  durationMin: z
    .number()
    .int()
    .min(10)
    .max(480)
    .refine((value) => value % 5 === 0, {
      message: 'La duración debe ser múltiplo de 5 minutos',
    }),
  modality: z.enum(MODALITIES),
};

export const createServiceSchema = z.object(fields);
export type CreateServiceInput = z.infer<typeof createServiceSchema>;

export const updateServiceSchema = z.object({
  categoryId: fields.categoryId.optional(),
  title: fields.title.optional(),
  description: fields.description.optional(),
  priceCop: fields.priceCop.optional(),
  durationMin: fields.durationMin.optional(),
  modality: fields.modality.optional(),
  isActive: z.boolean().optional(),
});
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
