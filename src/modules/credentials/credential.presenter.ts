import type {
  CredentialStatus,
  CredentialType,
} from '../../generated/prisma/enums.js';
import type { SpecialtyDto } from '../professionals/professional.presenter.js';

/** Contract `Credential` (owner/admin view). Never includes the file path. */
export type CredentialDto = {
  id: string;
  type: CredentialType;
  title: string;
  institution: string;
  issuedYear: number;
  status: CredentialStatus;
  rejectionReason: string | null;
  createdAt: string;
};

export type PublicCredentialDto = Pick<
  CredentialDto,
  'id' | 'type' | 'title' | 'institution' | 'issuedYear'
>;

export type AdminCredentialDto = CredentialDto & {
  professional: {
    id: string;
    firstName: string;
    lastName: string;
    licenseNumber: string;
    specialty: SpecialtyDto;
  };
};

type CredentialRecord = {
  id: string;
  type: CredentialType;
  title: string;
  institution: string;
  issuedYear: number;
  status: CredentialStatus;
  rejectionReason: string | null;
  createdAt: Date;
};

export function toCredentialDto(c: CredentialRecord): CredentialDto {
  return {
    id: c.id,
    type: c.type,
    title: c.title,
    institution: c.institution,
    issuedYear: c.issuedYear,
    status: c.status,
    rejectionReason: c.rejectionReason,
    createdAt: c.createdAt.toISOString(),
  };
}

export function toPublicCredentialDto(
  c: CredentialRecord,
): PublicCredentialDto {
  return {
    id: c.id,
    type: c.type,
    title: c.title,
    institution: c.institution,
    issuedYear: c.issuedYear,
  };
}
