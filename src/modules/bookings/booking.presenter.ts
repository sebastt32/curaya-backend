import type {
  BookingStatus,
  ServiceModality,
} from '../../generated/prisma/enums.js';

/** Contract `Booking`. */
export type BookingDto = {
  id: string;
  startAt: string;
  endAt: string;
  status: BookingStatus;
  address: string | null;
  notes: string | null;
  service: {
    id: string;
    title: string;
    modality: ServiceModality;
    priceCop: number;
  };
  professional: { id: string; firstName: string; lastName: string };
  client: {
    id: string;
    firstName: string;
    lastName: string;
    phoneWhatsapp: string | null;
  };
  hasReview: boolean;
  createdAt: string;
};

export const bookingInclude = {
  service: {
    select: { id: true, title: true, modality: true, priceCop: true },
  },
  professional: {
    select: {
      id: true,
      userId: true,
      user: { select: { firstName: true, lastName: true } },
    },
  },
  client: {
    select: { id: true, firstName: true, lastName: true, phoneWhatsapp: true },
  },
  review: { select: { id: true } },
} as const;

export type BookingRecord = {
  id: string;
  clientId: string;
  startAt: Date;
  endAt: Date;
  status: BookingStatus;
  address: string | null;
  notes: string | null;
  createdAt: Date;
  service: {
    id: string;
    title: string;
    modality: ServiceModality;
    priceCop: number;
  };
  professional: {
    id: string;
    userId: string;
    user: { firstName: string; lastName: string };
  };
  client: {
    id: string;
    firstName: string;
    lastName: string;
    phoneWhatsapp: string | null;
  };
  review: { id: string } | null;
};

export function toBookingDto(b: BookingRecord): BookingDto {
  return {
    id: b.id,
    startAt: b.startAt.toISOString(),
    endAt: b.endAt.toISOString(),
    status: b.status,
    address: b.address,
    notes: b.notes,
    service: {
      id: b.service.id,
      title: b.service.title,
      modality: b.service.modality,
      priceCop: b.service.priceCop,
    },
    professional: {
      id: b.professional.id,
      firstName: b.professional.user.firstName,
      lastName: b.professional.user.lastName,
    },
    client: {
      id: b.client.id,
      firstName: b.client.firstName,
      lastName: b.client.lastName,
      phoneWhatsapp: b.client.phoneWhatsapp,
    },
    hasReview: b.review !== null,
    createdAt: b.createdAt.toISOString(),
  };
}
