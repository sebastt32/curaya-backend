import { addDays, bogotaDateOf } from '../../src/shared/time/bogota.js';
import { bearer, createProfessional, TestApp } from './test-app.js';

export const ALL_WEEK = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  startTime: '08:00',
  endTime: '18:00',
}));

/** Bogota date `days` from today. */
export function bogotaDateIn(days: number): string {
  return addDays(bogotaDateOf(new Date()), days);
}

/** A professional available every day 08:00-18:00 with one active service. */
export async function bookableProfessional(
  t: TestApp,
  service: Record<string, unknown> = {},
): Promise<{
  accessToken: string;
  userId: string;
  professionalId: string;
  serviceId: string;
}> {
  const pro = await createProfessional(t);
  await t
    .http()
    .put('/api/v1/professionals/me/availability')
    .set(bearer(pro.accessToken))
    .send(ALL_WEEK)
    .expect(200);
  const category = await t.prisma.serviceCategory.findFirstOrThrow();
  const res = await t
    .http()
    .post('/api/v1/professionals/me/services')
    .set(bearer(pro.accessToken))
    .send({
      categoryId: category.id,
      title: 'Consulta de control',
      description: 'Consulta de control con valoración completa',
      priceCop: 60000,
      durationMin: 60,
      modality: 'in_person',
      ...service,
    })
    .expect(201);
  return { ...pro, serviceId: res.body.id };
}

/** Inserts a booking in the past directly (the API only books future slots). */
export async function pastBooking(
  t: TestApp,
  clientId: string,
  pro: { professionalId: string; serviceId: string },
  status: 'scheduled' | 'confirmed' | 'completed' = 'confirmed',
  daysAgo = 1,
): Promise<string> {
  // Distinct days per call avoid overlapping bookings of the same professional.
  const startAt = new Date(
    Date.now() - daysAgo * 24 * 60 * 60 * 1000 - 3 * 60 * 60 * 1000,
  );
  const booking = await t.prisma.booking.create({
    data: {
      clientId,
      professionalId: pro.professionalId,
      serviceId: pro.serviceId,
      startAt,
      endAt: new Date(startAt.getTime() + 60 * 60 * 1000),
      status,
    },
  });
  return booking.id;
}
