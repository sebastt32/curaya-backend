import { z } from 'zod';

const profileFields = {
  specialtyId: z.number().int().positive(),
  licenseNumber: z.string().trim().min(1).max(30),
  city: z.string().trim().min(1).max(80),
  bio: z.string().trim().max(1000),
};

export const createProfileSchema = z.object({
  specialtyId: profileFields.specialtyId,
  licenseNumber: profileFields.licenseNumber,
  city: profileFields.city,
  bio: profileFields.bio.optional(),
});
export type CreateProfileInput = z.infer<typeof createProfileSchema>;

export const updateProfileSchema = z.object({
  specialtyId: profileFields.specialtyId.optional(),
  licenseNumber: profileFields.licenseNumber.optional(),
  city: profileFields.city.optional(),
  bio: profileFields.bio.nullable().optional(),
});
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
