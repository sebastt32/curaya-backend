import { z } from 'zod';
import { paginationSchema } from '../../shared/http/pagination.js';
import { isValidDate } from '../../shared/time/bogota.js';

export const slotsQuerySchema = z.object({
  serviceId: z.uuid(),
  date: z
    .string()
    .refine(isValidDate, {
      message: 'Usa una fecha válida con formato YYYY-MM-DD',
    }),
});
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const createBookingSchema = z.object({
  serviceId: z.uuid(),
  startAt: z.iso
    .datetime({ offset: true })
    .transform((value) => new Date(value)),
  address: z.string().trim().min(1).max(255).optional(),
  notes: z.string().trim().max(500).optional(),
});
export type CreateBookingInput = z.infer<typeof createBookingSchema>;

export const myBookingsQuerySchema = paginationSchema.extend({
  scope: z.enum(['upcoming', 'past']).default('upcoming'),
});
export type MyBookingsQuery = z.infer<typeof myBookingsQuerySchema>;

export const changeStatusSchema = z.object({
  status: z.enum([
    'scheduled',
    'confirmed',
    'cancelled',
    'completed',
    'no_show',
  ]),
  comment: z.string().trim().max(255).optional(),
});
export type ChangeStatusInput = z.infer<typeof changeStatusSchema>;
