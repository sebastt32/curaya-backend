import { z } from 'zod';
import { personNameSchema, phoneE164Schema } from '../auth/auth.schemas.js';

export const updateMeSchema = z.object({
  firstName: personNameSchema.optional(),
  lastName: personNameSchema.optional(),
  phoneWhatsapp: phoneE164Schema.nullable().optional(),
  whatsappOptIn: z.boolean().optional(),
});
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

export const pushTokenSchema = z.object({
  token: z.string().trim().min(1).max(255),
});
