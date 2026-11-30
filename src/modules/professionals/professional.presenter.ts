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

export const profileInclude = {
  specialty: { select: { id: true, name: true } },
} as const;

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

export type RatingDto = { average: number | null; count: number };

/** Contract `ProfessionalSummary` (public). */
export type ProfessionalSummaryDto = {
  id: string;
  firstName: string;
  lastName: string;
  city: string;
  specialty: SpecialtyDto;
  isVerified: boolean;
  photoUrl: string | null;
  rating: RatingDto;
};

export const summaryInclude = {
  specialty: { select: { id: true, name: true } },
  user: { select: { firstName: true, lastName: true } },
} as const;

type SummaryRecord = {
  id: string;
  city: string;
  isVerified: boolean;
  photoUrl: string | null;
  specialty: SpecialtyDto;
  user: { firstName: string; lastName: string };
};

export function toSummaryDto(
  p: SummaryRecord,
  rating: RatingDto,
): ProfessionalSummaryDto {
  return {
    id: p.id,
    firstName: p.user.firstName,
    lastName: p.user.lastName,
    city: p.city,
    specialty: { id: p.specialty.id, name: p.specialty.name },
    isVerified: p.isVerified,
    photoUrl: p.photoUrl,
    rating,
  };
}

/** Average rounded to one decimal; null when there are no reviews. */
export function toRating(
  average: number | null | undefined,
  count: number | null | undefined,
): RatingDto {
  const n = count ?? 0;
  if (!n || average === null || average === undefined)
    return { average: null, count: n };
  return { average: Math.round(average * 10) / 10, count: n };
}
