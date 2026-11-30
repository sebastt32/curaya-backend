export type SpecialtyDto = { id: number; name: string };

/** Contract `ProfessionalProfile` (owner view). */
export type ProfessionalProfileDto = {
  id: string;
  specialty: SpecialtyDto;
  licenseNumber: string;
  city: string;
  bio: string | null;
  photoUrl: string | null;
  isVerified: boolean;
};

export const profileInclude = { specialty: { select: { id: true, name: true } } } as const;

type ProfileRecord = {
  id: string;
  specialty: SpecialtyDto;
  licenseNumber: string;
  city: string;
  bio: string | null;
  photoUrl: string | null;
  isVerified: boolean;
};

export function toProfileDto(p: ProfileRecord): ProfessionalProfileDto {
  return {
    id: p.id,
    specialty: { id: p.specialty.id, name: p.specialty.name },
    licenseNumber: p.licenseNumber,
    city: p.city,
    bio: p.bio,
    photoUrl: p.photoUrl,
    isVerified: p.isVerified,
  };
}
