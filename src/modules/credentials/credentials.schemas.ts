import { z } from 'zod';
import { paginationSchema } from '../../shared/http/pagination.js';

export const CREDENTIAL_TYPES = [
  'degree',
  'specialization',
  'certificate',
  'license',
] as const;

/** Text fields of the multipart upload (values arrive as strings). */
export const uploadCredentialSchema = z.object({
  type: z.enum(CREDENTIAL_TYPES),
  title: z.string().trim().min(1).max(150),
  institution: z.string().trim().min(1).max(150),
  issuedYear: z.coerce
    .number()
    .int()
    .min(1950)
    .refine((year) => year <= new Date().getUTCFullYear(), {
      message: 'El año no puede ser futuro',
    }),
});
export type UploadCredentialInput = z.infer<typeof uploadCredentialSchema>;

export const adminCredentialsQuerySchema = paginationSchema.extend({
  status: z.enum(['pending', 'approved', 'rejected']).default('pending'),
});
export type AdminCredentialsQuery = z.infer<typeof adminCredentialsQuerySchema>;

export const reviewCredentialSchema = z
  .object({
    status: z.enum(['approved', 'rejected']),
    rejectionReason: z.string().trim().min(1).max(255).optional(),
  })
  .refine((v) => v.status !== 'rejected' || !!v.rejectionReason, {
    path: ['rejectionReason'],
    message: 'Indica el motivo del rechazo',
  });
export type ReviewCredentialInput = z.infer<typeof reviewCredentialSchema>;
