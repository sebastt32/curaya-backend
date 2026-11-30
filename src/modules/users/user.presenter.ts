import type { UserRole } from '../../generated/prisma/enums.js';

/** Contract `User` shape. */
export type UserDto = {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phoneWhatsapp: string | null;
  whatsappOptIn: boolean;
  professionalId: string | null;
};

/** Prisma include that loads what toUserDto needs. */
export const userWithProfessional = {
  professional: { select: { id: true } },
} as const;

type UserRecord = {
  id: string;
  email: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phoneWhatsapp: string | null;
  whatsappOptIn: boolean;
  professional?: { id: string } | null;
};

export function toUserDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    firstName: user.firstName,
    lastName: user.lastName,
    phoneWhatsapp: user.phoneWhatsapp,
    whatsappOptIn: user.whatsappOptIn,
    professionalId: user.professional?.id ?? null,
  };
}
