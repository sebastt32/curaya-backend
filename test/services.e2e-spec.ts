import { isDatabaseReachable, truncateAll } from './support/database.js';
import {
  bearer,
  createProfessional,
  createTestApp,
  registerUser,
  TestApp,
} from './support/test-app.js';

const hasDb = await isDatabaseReachable();

describe.skipIf(!hasDb)(
  'F3 Services and availability (e2e, real database)',
  () => {
    let t: TestApp;

    beforeAll(async () => {
      await truncateAll();
      t = await createTestApp();
    });

    afterAll(async () => {
      await t?.app.close();
    });

    const serviceBody = async () => ({
      categoryId: (
        await t.prisma.serviceCategory.findFirstOrThrow({
          where: { slug: 'terapia-fisica' },
        })
      ).id,
      title: 'Terapia física a domicilio',
      description: 'Sesión de terapia física para recuperación de lesiones',
      priceCop: 90000,
      durationMin: 60,
      modality: 'home_visit',
    });

    it('publishes, edits and soft-deletes services', async () => {
      const pro = await createProfessional(t);
      const body = await serviceBody();
      const created = await t
        .http()
        .post('/api/v1/professionals/me/services')
        .set(bearer(pro.accessToken))
        .send(body)
        .expect(201);
      expect(created.body).toEqual({
        id: expect.any(String),
        ...body,
        isActive: true,
      });

      const invalid = await t
        .http()
        .post('/api/v1/professionals/me/services')
        .set(bearer(pro.accessToken))
        .send({ ...body, durationMin: 42, title: 'abc' })
        .expect(400);
      expect(Object.keys(invalid.body.details.fields).sort()).toEqual([
        'durationMin',
        'title',
      ]);

      const patched = await t
        .http()
        .patch(`/api/v1/professionals/me/services/${created.body.id}`)
        .set(bearer(pro.accessToken))
        .send({ priceCop: 95000 })
        .expect(200);
      expect(patched.body.priceCop).toBe(95000);

      await t
        .http()
        .delete(`/api/v1/professionals/me/services/${created.body.id}`)
        .set(bearer(pro.accessToken))
        .expect(204);
      const list = await t
        .http()
        .get('/api/v1/professionals/me/services')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(list.body).toEqual([
        expect.objectContaining({ id: created.body.id, isActive: false }),
      ]);

      const other = await createProfessional(t);
      const notMine = await t
        .http()
        .patch(`/api/v1/professionals/me/services/${created.body.id}`)
        .set(bearer(other.accessToken))
        .send({ priceCop: 1 })
        .expect(404);
      expect(notMine.body.code).toBe('NOT_FOUND');
    });

    it('requires a profile to publish a service', async () => {
      const pro = await registerUser(t, 'professional');
      const res = await t
        .http()
        .post('/api/v1/professionals/me/services')
        .set(bearer(pro.accessToken))
        .send(await serviceBody())
        .expect(422);
      expect(res.body.code).toBe('PROFILE_REQUIRED');
    });

    it('replaces the weekly availability and rejects overlaps', async () => {
      const pro = await createProfessional(t);
      const blocks = [
        { weekday: 5, startTime: '14:00', endTime: '18:00' },
        { weekday: 1, startTime: '08:00', endTime: '12:00' },
        { weekday: 1, startTime: '12:00', endTime: '13:30' },
      ];
      const put = await t
        .http()
        .put('/api/v1/professionals/me/availability')
        .set(bearer(pro.accessToken))
        .send(blocks)
        .expect(200);
      expect(put.body).toEqual([blocks[1], blocks[2], blocks[0]]);
      const get = await t
        .http()
        .get('/api/v1/professionals/me/availability')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(get.body).toEqual(put.body);

      const overlap = await t
        .http()
        .put('/api/v1/professionals/me/availability')
        .set(bearer(pro.accessToken))
        .send([
          { weekday: 2, startTime: '08:00', endTime: '12:00' },
          { weekday: 2, startTime: '11:00', endTime: '13:00' },
        ])
        .expect(400);
      expect(overlap.body.code).toBe('VALIDATION_ERROR');
      const unchanged = await t
        .http()
        .get('/api/v1/professionals/me/availability')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(unchanged.body).toEqual(put.body);

      await t
        .http()
        .put('/api/v1/professionals/me/availability')
        .set(bearer(pro.accessToken))
        .send([])
        .expect(200, []);
    });
  },
);
