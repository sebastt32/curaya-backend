import { isDatabaseReachable, truncateAll } from './support/database.js';
import {
  bearer,
  createProfessional,
  createTestApp,
  TestApp,
} from './support/test-app.js';

const hasDb = await isDatabaseReachable();

describe.skipIf(!hasDb)(
  'F4 Marketplace search and public profiles (e2e, real database)',
  () => {
    let t: TestApp;
    let verified: Awaited<ReturnType<typeof createProfessional>>;
    let unverified: Awaited<ReturnType<typeof createProfessional>>;
    const ids: Record<string, string> = {};

    const publish = async (
      token: string,
      overrides: Record<string, unknown>,
    ) => {
      const category = await t.prisma.serviceCategory.findFirstOrThrow({
        where: { slug: 'terapia-fisica' },
      });
      const res = await t
        .http()
        .post('/api/v1/professionals/me/services')
        .set(bearer(token))
        .send({
          categoryId: category.id,
          title: 'Servicio de prueba',
          description: 'Descripción del servicio con suficiente texto',
          priceCop: 50000,
          durationMin: 30,
          modality: 'in_person',
          ...overrides,
        })
        .expect(201);
      return res.body.id as string;
    };

    beforeAll(async () => {
      await truncateAll();
      t = await createTestApp();
      unverified = await createProfessional(
        t,
        { city: 'Medellín' },
        { firstName: 'Úrsula', lastName: 'Gómez' },
      );
      verified = await createProfessional(
        t,
        { city: 'Bogotá' },
        { firstName: 'Andrés', lastName: 'Rojas' },
      );
      await t.prisma.professional.update({
        where: { id: verified.professionalId },
        data: { isVerified: true },
      });

      // The unverified one has the better text match: verified must still come first.
      ids.unverifiedMatch = await publish(unverified.accessToken, {
        title: 'Masaje terapéutico',
        priceCop: 30000,
      });
      ids.verifiedMatch = await publish(verified.accessToken, {
        title: 'Rehabilitación de rodilla',
        description: 'Incluye masaje terapéutico y ejercicios guiados',
        priceCop: 120000,
        modality: 'home_visit',
      });
      ids.other = await publish(verified.accessToken, {
        title: 'Valoración postural',
        priceCop: 70000,
      });
      ids.inactive = await publish(verified.accessToken, {
        title: 'Masaje inactivo',
        priceCop: 10000,
      });
      await t
        .http()
        .delete(`/api/v1/professionals/me/services/${ids.inactive}`)
        .set(bearer(verified.accessToken))
        .expect(204);
    });

    afterAll(async () => {
      await t?.app.close();
    });

    const search = (query: Record<string, string | number | boolean> = {}) =>
      t.http().get('/api/v1/services').query(query).expect(200);

    it('lists only active services, verified professionals first', async () => {
      const res = await search();
      expect(res.body.total).toBe(3);
      expect(res.body.page).toBe(1);
      expect(res.body.pageSize).toBe(20);
      const order = res.body.items.map((i: { id: string }) => i.id);
      expect(order).not.toContain(ids.inactive);
      expect(order.slice(-1)).toEqual([ids.unverifiedMatch]);
      expect(res.body.items[0]).toMatchObject({
        category: { slug: 'terapia-fisica' },
        professional: {
          id: verified.professionalId,
          isVerified: true,
          city: 'Bogotá',
          rating: { average: null, count: 0 },
        },
      });
      expect(res.body.items[0]).not.toHaveProperty('categoryId');
    });

    it('relevance: verified first, then text match', async () => {
      const res = await search({ q: 'MASAJE terapeutico' });
      expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([
        ids.verifiedMatch,
        ids.unverifiedMatch,
      ]);
    });

    it('matches category, specialty and professional name ignoring case and accents', async () => {
      expect(
        (await search({ q: 'ursula' })).body.items.map(
          (i: { id: string }) => i.id,
        ),
      ).toEqual([ids.unverifiedMatch]);
      expect((await search({ q: 'FISIOTERAPÍA' })).body.total).toBe(3);
      expect((await search({ q: 'terapia fisica' })).body.total).toBe(3);
      expect((await search({ q: 'zzz-no-match' })).body).toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      });
      expect((await search({ q: '%' })).body.total).toBe(0);
    });

    it('applies filters and price sorting', async () => {
      expect((await search({ verifiedOnly: true })).body.total).toBe(2);
      expect((await search({ city: 'medellin' })).body.total).toBe(1);
      expect(
        (await search({ modality: 'home_visit' })).body.items.map(
          (i: { id: string }) => i.id,
        ),
      ).toEqual([ids.verifiedMatch]);
      expect(
        (await search({ minPrice: 50000, maxPrice: 100000 })).body.items.map(
          (i: { id: string }) => i.id,
        ),
      ).toEqual([ids.other]);
      const asc = (await search({ sort: 'price_asc' })).body.items.map(
        (i: { priceCop: number }) => i.priceCop,
      );
      expect(asc).toEqual([30000, 70000, 120000]);
      const desc = (await search({ sort: 'price_desc', pageSize: 2, page: 2 }))
        .body;
      expect(desc.items.map((i: { priceCop: number }) => i.priceCop)).toEqual([
        30000,
      ]);
      expect(desc.total).toBe(3);
    });

    it('validates query parameters', async () => {
      const res = await t
        .http()
        .get('/api/v1/services')
        .query({ pageSize: 51, sort: 'cheap' })
        .expect(400);
      expect(Object.keys(res.body.details.fields).sort()).toEqual([
        'pageSize',
        'sort',
      ]);
    });

    it('returns service detail and 404 when inactive', async () => {
      const res = await t
        .http()
        .get(`/api/v1/services/${ids.verifiedMatch}`)
        .expect(200);
      expect(res.body).toMatchObject({
        id: ids.verifiedMatch,
        description: expect.any(String),
        professional: { firstName: 'Andrés' },
      });
      const gone = await t
        .http()
        .get(`/api/v1/services/${ids.inactive}`)
        .expect(404);
      expect(gone.body.code).toBe('NOT_FOUND');
    });

    it('returns the public professional profile without private data', async () => {
      const pro = await t.prisma.professional.findUniqueOrThrow({
        where: { id: verified.professionalId },
      });
      await t.prisma.credential.createMany({
        data: [
          {
            professionalId: pro.id,
            type: 'degree',
            title: 'Aprobado',
            institution: 'U',
            issuedYear: 2015,
            filePath: 'credentials/x/secret.pdf',
            status: 'approved',
          },
          {
            professionalId: pro.id,
            type: 'certificate',
            title: 'Pendiente',
            institution: 'U',
            issuedYear: 2016,
            filePath: 'credentials/x/secret2.pdf',
          },
        ],
      });
      const res = await t
        .http()
        .get(`/api/v1/professionals/${pro.id}`)
        .expect(200);
      expect(res.body).toMatchObject({
        id: pro.id,
        firstName: 'Andrés',
        lastName: 'Rojas',
        licenseNumber: 'RM-12345',
        isVerified: true,
        rating: { average: null, count: 0 },
        credentials: [
          {
            id: expect.any(String),
            type: 'degree',
            title: 'Aprobado',
            institution: 'U',
            issuedYear: 2015,
          },
        ],
      });
      expect(res.body.credentials).toHaveLength(1);
      expect(res.body.services.map((s: { id: string }) => s.id).sort()).toEqual(
        [ids.verifiedMatch, ids.other].sort(),
      );
      expect(JSON.stringify(res.body)).not.toMatch(/secret|filePath|email/);

      const reviews = await t
        .http()
        .get(`/api/v1/professionals/${pro.id}/reviews`)
        .expect(200);
      expect(reviews.body).toEqual({
        items: [],
        total: 0,
        page: 1,
        pageSize: 20,
      });
    });

    it('keeps /professionals/me for the owner and 404s unknown ids', async () => {
      await t
        .http()
        .get('/api/v1/professionals/me')
        .set(bearer(verified.accessToken))
        .expect(200);
      const res = await t
        .http()
        .get('/api/v1/professionals/00000000-0000-4000-8000-000000000000')
        .expect(404);
      expect(res.body.code).toBe('NOT_FOUND');
    });
  },
);
