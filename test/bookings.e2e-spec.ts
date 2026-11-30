import {
  bookableProfessional,
  bogotaDateIn,
  pastBooking,
} from './support/booking-fixtures.js';
import { isDatabaseReachable, truncateAll } from './support/database.js';
import {
  bearer,
  createTestApp,
  registerUser,
  TestApp,
} from './support/test-app.js';

const hasDb = await isDatabaseReachable();

describe.skipIf(!hasDb)('F5 Bookings (e2e, real database)', () => {
  let t: TestApp;

  beforeAll(async () => {
    await truncateAll();
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.app.close();
  });

  const slotsFor = async (
    pro: { professionalId: string; serviceId: string },
    date: string,
  ) =>
    (
      await t
        .http()
        .get(`/api/v1/professionals/${pro.professionalId}/slots`)
        .query({ serviceId: pro.serviceId, date })
        .expect(200)
    ).body as { startAt: string; endAt: string }[];

  it('lists slots, books one (happy path) and removes it from the free slots', async () => {
    const pro = await bookableProfessional(t);
    const client = await registerUser(t, 'client');
    const date = bogotaDateIn(7);
    const slots = await slotsFor(pro, date);
    expect(slots).toHaveLength(10);
    expect(slots[0].startAt).toBe(`${date}T13:00:00.000Z`);

    const res = await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(client.accessToken))
      .send({
        serviceId: pro.serviceId,
        startAt: slots[0].startAt,
        notes: 'Primera consulta',
      })
      .expect(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      startAt: slots[0].startAt,
      endAt: slots[0].endAt,
      status: 'scheduled',
      address: null,
      notes: 'Primera consulta',
      service: {
        id: pro.serviceId,
        title: 'Consulta de control',
        modality: 'in_person',
        priceCop: 60000,
      },
      professional: {
        id: pro.professionalId,
        firstName: 'Pedro',
        lastName: 'Pérez',
      },
      client: {
        id: client.user.id,
        firstName: 'Carla',
        lastName: 'Pérez',
        phoneWhatsapp: '+573001234567',
      },
      hasReview: false,
      createdAt: expect.any(String),
    });

    const history = await t.prisma.bookingStatusHistory.findMany({
      where: { bookingId: res.body.id },
    });
    expect(history).toMatchObject([
      { oldStatus: null, newStatus: 'scheduled', changedById: client.user.id },
    ]);
    const reminders = await t.prisma.reminder.findMany({
      where: { bookingId: res.body.id },
      orderBy: { type: 'asc' },
    });
    expect(reminders.map((r) => [r.type, r.status])).toEqual([
      ['h24', 'pending'],
      ['h2', 'pending'],
    ]);

    expect((await slotsFor(pro, date)).map((s) => s.startAt)).not.toContain(
      slots[0].startAt,
    );

    const mine = await t
      .http()
      .get('/api/v1/bookings/me')
      .set(bearer(client.accessToken))
      .expect(200);
    expect(mine.body.items.map((b: { id: string }) => b.id)).toEqual([
      res.body.id,
    ]);
    const agenda = await t
      .http()
      .get('/api/v1/bookings/me')
      .set(bearer(pro.accessToken))
      .expect(200);
    expect(agenda.body.total).toBe(1);
    await t
      .http()
      .get(`/api/v1/bookings/${res.body.id}`)
      .set(bearer(pro.accessToken))
      .expect(200);
    const stranger = await registerUser(t, 'client');
    const forbidden = await t
      .http()
      .get(`/api/v1/bookings/${res.body.id}`)
      .set(bearer(stranger.accessToken))
      .expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
  });

  it('two concurrent bookings of the same slot: exactly one 201 and one 409 SLOT_TAKEN', async () => {
    const pro = await bookableProfessional(t);
    const [a, b] = await Promise.all([
      registerUser(t, 'client'),
      registerUser(t, 'client'),
    ]);
    const [slot] = await slotsFor(pro, bogotaDateIn(8));
    const responses = await Promise.all(
      [a, b].map((c) =>
        t
          .http()
          .post('/api/v1/bookings')
          .set(bearer(c.accessToken))
          .send({ serviceId: pro.serviceId, startAt: slot.startAt }),
      ),
    );
    expect(responses.map((r) => r.status).sort((x, y) => x - y)).toEqual([
      201, 409,
    ]);
    const conflict = responses.find((r) => r.status === 409)!;
    expect(conflict.body).toMatchObject({
      statusCode: 409,
      code: 'SLOT_TAKEN',
    });
    expect(
      await t.prisma.booking.count({
        where: { professionalId: pro.professionalId },
      }),
    ).toBe(1);
  });

  it('an overlapping booking of a different service of the same professional is SLOT_TAKEN', async () => {
    const pro = await bookableProfessional(t);
    const category = await t.prisma.serviceCategory.findFirstOrThrow();
    const longService = await t
      .http()
      .post('/api/v1/professionals/me/services')
      .set(bearer(pro.accessToken))
      .send({
        categoryId: category.id,
        title: 'Sesión larga',
        description: 'Sesión de dos horas de duración total',
        priceCop: 1,
        durationMin: 120,
        modality: 'telehealth',
      })
      .expect(201);
    const client = await registerUser(t, 'client');
    const date = bogotaDateIn(9);
    await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(client.accessToken))
      .send({
        serviceId: longService.body.id,
        startAt: `${date}T13:00:00.000Z`,
      })
      .expect(201);
    const res = await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(client.accessToken))
      .send({ serviceId: pro.serviceId, startAt: `${date}T14:00:00.000Z` })
      .expect(409);
    expect(res.body.code).toBe('SLOT_TAKEN');
  });

  it('rejects starts that are not valid slots with SLOT_UNAVAILABLE and home visits without address', async () => {
    const pro = await bookableProfessional(t, { modality: 'home_visit' });
    const client = await registerUser(t, 'client');
    const date = bogotaDateIn(7);
    const offGrid = await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(client.accessToken))
      .send({
        serviceId: pro.serviceId,
        startAt: `${date}T13:30:00.000Z`,
        address: 'Calle 1 # 2-3',
      })
      .expect(422);
    expect(offGrid.body.code).toBe('SLOT_UNAVAILABLE');
    const noAddress = await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(client.accessToken))
      .send({ serviceId: pro.serviceId, startAt: `${date}T13:00:00.000Z` })
      .expect(400);
    expect(noAddress.body.details.fields).toHaveProperty('address');
    const tooFar = await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(client.accessToken))
      .send({
        serviceId: pro.serviceId,
        startAt: `${bogotaDateIn(61)}T13:00:00.000Z`,
        address: 'Calle 1',
      })
      .expect(422);
    expect(tooFar.body.code).toBe('SLOT_UNAVAILABLE');
    expect(await slotsFor(pro, bogotaDateIn(61))).toEqual([]);
  });

  it('only clients can book', async () => {
    const pro = await bookableProfessional(t);
    const [slot] = await slotsFor(pro, bogotaDateIn(7));
    const res = await t
      .http()
      .post('/api/v1/bookings')
      .set(bearer(pro.accessToken))
      .send({ serviceId: pro.serviceId, startAt: slot.startAt })
      .expect(403);
    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('enforces the status transition rules', async () => {
    const pro = await bookableProfessional(t);
    const client = await registerUser(t, 'client');
    const [slot] = await slotsFor(pro, bogotaDateIn(10));
    const booking = (
      await t
        .http()
        .post('/api/v1/bookings')
        .set(bearer(client.accessToken))
        .send({ serviceId: pro.serviceId, startAt: slot.startAt })
        .expect(201)
    ).body;
    const patch = (token: string, id: string, status: string) =>
      t
        .http()
        .patch(`/api/v1/bookings/${id}/status`)
        .set(bearer(token))
        .send({ status });

    const clientConfirm = await patch(
      client.accessToken,
      booking.id,
      'confirmed',
    ).expect(422);
    expect(clientConfirm.body.code).toBe('BOOKING_TRANSITION_INVALID');
    const earlyComplete = await patch(
      pro.accessToken,
      booking.id,
      'completed',
    ).expect(422);
    expect(earlyComplete.body.code).toBe('BOOKING_TRANSITION_INVALID');

    const confirmed = await patch(
      pro.accessToken,
      booking.id,
      'confirmed',
    ).expect(200);
    expect(confirmed.body.status).toBe('confirmed');
    const cancelled = await patch(
      client.accessToken,
      booking.id,
      'cancelled',
    ).expect(200);
    expect(cancelled.body.status).toBe('cancelled');
    await patch(pro.accessToken, booking.id, 'confirmed').expect(422);

    const history = await t.prisma.bookingStatusHistory.findMany({
      where: { bookingId: booking.id },
      orderBy: { id: 'asc' },
    });
    expect(history.map((h) => h.newStatus)).toEqual([
      'scheduled',
      'confirmed',
      'cancelled',
    ]);
    const reminders = await t.prisma.reminder.findMany({
      where: { bookingId: booking.id },
    });
    expect(reminders.every((r) => r.status === 'skipped')).toBe(true);
    // A cancelled booking frees its slot.
    expect(
      (await slotsFor(pro, bogotaDateIn(10))).map((s) => s.startAt),
    ).toContain(slot.startAt);

    const past = await pastBooking(t, client.user.id, pro);
    await patch(client.accessToken, past, 'cancelled').expect(422);
    const done = await patch(pro.accessToken, past, 'completed').expect(200);
    expect(done.body.status).toBe('completed');

    const upcoming = await t
      .http()
      .get('/api/v1/bookings/me')
      .set(bearer(client.accessToken))
      .expect(200);
    expect(upcoming.body.total).toBe(0);
    const pastPage = await t
      .http()
      .get('/api/v1/bookings/me')
      .query({ scope: 'past' })
      .set(bearer(client.accessToken))
      .expect(200);
    expect(pastPage.body.items.map((b: { id: string }) => b.id)).toEqual([
      booking.id,
      past,
    ]);
  });
});
