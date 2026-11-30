import {
  bookableProfessional,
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

describe.skipIf(!hasDb)('F7 Reviews (e2e, real database)', () => {
  let t: TestApp;

  beforeAll(async () => {
    await truncateAll();
    t = await createTestApp();
  });

  afterAll(async () => {
    await t?.app.close();
  });

  const review = (
    token: string,
    bookingId: string,
    body: Record<string, unknown>,
  ) =>
    t
      .http()
      .post(`/api/v1/bookings/${bookingId}/review`)
      .set(bearer(token))
      .send(body);

  it('allows one review per completed booking and aggregates the rating', async () => {
    const pro = await bookableProfessional(t);
    const other = await bookableProfessional(t);
    const client = await registerUser(t, 'client');
    const stranger = await registerUser(t, 'client');

    const notCompleted = await pastBooking(t, client.user.id, pro, 'confirmed');
    const res = await review(client.accessToken, notCompleted, {
      rating: 5,
    }).expect(422);
    expect(res.body.code).toBe('REVIEW_NOT_ALLOWED');

    await t
      .http()
      .patch(`/api/v1/bookings/${notCompleted}/status`)
      .set(bearer(pro.accessToken))
      .send({ status: 'completed' })
      .expect(200);
    const forbidden = await review(stranger.accessToken, notCompleted, {
      rating: 5,
    }).expect(403);
    expect(forbidden.body.code).toBe('FORBIDDEN');
    const invalid = await review(client.accessToken, notCompleted, {
      rating: 6,
    }).expect(400);
    expect(invalid.body.details.fields).toHaveProperty('rating');

    const created = await review(client.accessToken, notCompleted, {
      rating: 5,
      comment: 'Excelente atención',
    }).expect(201);
    expect(created.body).toEqual({
      id: expect.any(String),
      rating: 5,
      comment: 'Excelente atención',
      clientFirstName: 'Carla',
      createdAt: expect.any(String),
    });
    const again = await review(client.accessToken, notCompleted, {
      rating: 1,
    }).expect(409);
    expect(again.body.code).toBe('ALREADY_REVIEWED');

    const second = await pastBooking(t, client.user.id, pro, 'completed', 2);
    await review(client.accessToken, second, { rating: 4 }).expect(201);
    const low = await pastBooking(t, client.user.id, other, 'completed');
    await review(client.accessToken, low, { rating: 2 }).expect(201);

    const booking = await t
      .http()
      .get(`/api/v1/bookings/${notCompleted}`)
      .set(bearer(client.accessToken))
      .expect(200);
    expect(booking.body.hasReview).toBe(true);

    const profile = await t
      .http()
      .get(`/api/v1/professionals/${pro.professionalId}`)
      .expect(200);
    expect(profile.body.rating).toEqual({ average: 4.5, count: 2 });

    const reviews = await t
      .http()
      .get(`/api/v1/professionals/${pro.professionalId}/reviews`)
      .expect(200);
    expect(reviews.body.total).toBe(2);
    expect(reviews.body.items.map((r: { rating: number }) => r.rating)).toEqual(
      [4, 5],
    );
    expect(JSON.stringify(reviews.body)).not.toMatch(/lastName|email|phone/);

    const byRating = await t
      .http()
      .get('/api/v1/services')
      .query({ sort: 'rating' })
      .expect(200);
    expect(
      byRating.body.items.map(
        (i: { professional: { id: string } }) => i.professional.id,
      ),
    ).toEqual([pro.professionalId, other.professionalId]);
    expect(byRating.body.items[0].professional.rating).toEqual({
      average: 4.5,
      count: 2,
    });
    expect(
      await t.prisma.auditLog.count({ where: { action: 'review.create' } }),
    ).toBe(3);
  });
});
