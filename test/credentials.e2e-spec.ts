import { isDatabaseReachable, truncateAll } from './support/database.js';
import {
  bearer,
  createProfessional,
  createTestApp,
  loginAdmin,
  PDF_BYTES,
  registerUser,
  TestApp,
} from './support/test-app.js';

const hasDb = await isDatabaseReachable();

describe.skipIf(!hasDb)(
  'F2 Professional profile and credentials (e2e, real database)',
  () => {
    let t: TestApp;
    let adminToken: string;

    beforeAll(async () => {
      await truncateAll();
      t = await createTestApp();
      adminToken = await loginAdmin(t);
    });

    afterAll(async () => {
      await t?.app.close();
    });

    const upload = (
      token: string,
      file: Buffer = PDF_BYTES,
      filename = 'titulo.pdf',
    ) =>
      t
        .http()
        .post('/api/v1/professionals/me/credentials')
        .set(bearer(token))
        .field('type', 'degree')
        .field('title', 'Fisioterapeuta')
        .field('institution', 'Universidad del Rosario')
        .field('issuedYear', '2018')
        .attach('file', file, filename);

    it('lists specialties sorted by name and categories', async () => {
      const specialties = await t.http().get('/api/v1/specialties').expect(200);
      expect(specialties.body).toHaveLength(10);
      const names = specialties.body.map((s: { name: string }) => s.name);
      expect(names).toEqual(
        [...names].sort((a: string, b: string) => a.localeCompare(b, 'es')),
      );
      const categories = await t
        .http()
        .get('/api/v1/service-categories')
        .expect(200);
      expect(categories.body[0]).toEqual({
        id: expect.any(Number),
        name: 'Consulta general',
        slug: 'consulta-general',
      });
    });

    it('manages the professional profile', async () => {
      const pro = await registerUser(t, 'professional');
      const missing = await t
        .http()
        .get('/api/v1/professionals/me')
        .set(bearer(pro.accessToken))
        .expect(404);
      expect(missing.body.code).toBe('NOT_FOUND');

      const specialty = await t.prisma.specialty.findFirstOrThrow();
      const created = await t
        .http()
        .post('/api/v1/professionals/me')
        .set(bearer(pro.accessToken))
        .send({
          specialtyId: specialty.id,
          licenseNumber: 'RM-1',
          city: 'Cali',
          bio: 'Hola',
        })
        .expect(201);
      expect(created.body).toEqual({
        id: expect.any(String),
        specialty: { id: specialty.id, name: specialty.name },
        licenseNumber: 'RM-1',
        city: 'Cali',
        bio: 'Hola',
        photoUrl: null,
        isVerified: false,
      });

      const again = await t
        .http()
        .post('/api/v1/professionals/me')
        .set(bearer(pro.accessToken))
        .send({
          specialtyId: specialty.id,
          licenseNumber: 'RM-1',
          city: 'Cali',
        })
        .expect(409);
      expect(again.body.code).toBe('PROFILE_EXISTS');

      const patched = await t
        .http()
        .patch('/api/v1/professionals/me')
        .set(bearer(pro.accessToken))
        .send({ city: 'Medellín', bio: null })
        .expect(200);
      expect(patched.body).toMatchObject({ city: 'Medellín', bio: null });

      const me = await t
        .http()
        .get('/api/v1/me')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(me.body.professionalId).toBe(created.body.id);
    });

    it('forbids clients from professional endpoints', async () => {
      const client = await registerUser(t, 'client');
      const res = await t
        .http()
        .get('/api/v1/professionals/me')
        .set(bearer(client.accessToken))
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('requires a profile before uploading credentials', async () => {
      const pro = await registerUser(t, 'professional');
      const res = await upload(pro.accessToken).expect(422);
      expect(res.body.code).toBe('PROFILE_REQUIRED');
    });

    it('rejects files that are not PDF/JPEG/PNG by content', async () => {
      const pro = await createProfessional(t);
      const res = await upload(
        pro.accessToken,
        Buffer.from('MZ fake exe'),
        'trick.pdf',
      ).expect(400);
      expect(res.body.code).toBe('FILE_INVALID');
      const tooBig = await upload(
        pro.accessToken,
        Buffer.concat([PDF_BYTES, Buffer.alloc(5 * 1024 * 1024)]),
      ).expect(400);
      expect(tooBig.body.code).toBe('FILE_INVALID');
    });

    it('upload → admin review → approval flips is_verified; files stay private', async () => {
      const pro = await createProfessional(t);
      const uploaded = await upload(pro.accessToken).expect(201);
      expect(uploaded.body).toEqual({
        id: expect.any(String),
        type: 'degree',
        title: 'Fisioterapeuta',
        institution: 'Universidad del Rosario',
        issuedYear: 2018,
        status: 'pending',
        rejectionReason: null,
        createdAt: expect.any(String),
      });

      const mine = await t
        .http()
        .get('/api/v1/professionals/me/credentials')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(mine.body.map((c: { id: string }) => c.id)).toEqual([
        uploaded.body.id,
      ]);

      const queue = await t
        .http()
        .get('/api/v1/admin/credentials')
        .set(bearer(adminToken))
        .expect(200);
      const item = queue.body.items.find(
        (c: { id: string }) => c.id === uploaded.body.id,
      );
      expect(item.professional).toEqual({
        id: pro.professionalId,
        firstName: 'Pedro',
        lastName: 'Pérez',
        licenseNumber: 'RM-12345',
        specialty: { id: expect.any(Number), name: 'Fisioterapia' },
      });
      expect(JSON.stringify(queue.body)).not.toMatch(/filePath|credentials\//);

      const signed = await t
        .http()
        .get(`/api/v1/admin/credentials/${uploaded.body.id}/file-url`)
        .set(bearer(adminToken))
        .expect(200);
      const expiresIn = new Date(signed.body.expiresAt).getTime() - Date.now();
      expect(expiresIn).toBeGreaterThan(290_000);
      expect(expiresIn).toBeLessThanOrEqual(300_000);
      const filePath = new URL(signed.body.url).pathname;
      const file = await t.http().get(filePath).expect(200);
      expect(file.headers['content-type']).toBe('application/pdf');
      expect(Buffer.from(file.body).equals(PDF_BYTES)).toBe(true);
      await t.http().get(`${filePath}x`).expect(404);

      const rejectWithoutReason = await t
        .http()
        .patch(`/api/v1/admin/credentials/${uploaded.body.id}`)
        .set(bearer(adminToken))
        .send({ status: 'rejected' })
        .expect(400);
      expect(rejectWithoutReason.body.details.fields).toHaveProperty(
        'rejectionReason',
      );

      const approved = await t
        .http()
        .patch(`/api/v1/admin/credentials/${uploaded.body.id}`)
        .set(bearer(adminToken))
        .send({ status: 'approved' })
        .expect(200);
      expect(approved.body.status).toBe('approved');
      const profile = await t
        .http()
        .get('/api/v1/professionals/me')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(profile.body.isVerified).toBe(true);

      const notEditable = await t
        .http()
        .delete(`/api/v1/professionals/me/credentials/${uploaded.body.id}`)
        .set(bearer(pro.accessToken))
        .expect(422);
      expect(notEditable.body.code).toBe('CREDENTIAL_NOT_EDITABLE');

      await t
        .http()
        .patch(`/api/v1/admin/credentials/${uploaded.body.id}`)
        .set(bearer(adminToken))
        .send({ status: 'rejected', rejectionReason: 'Documento ilegible' })
        .expect(200);
      const after = await t
        .http()
        .get('/api/v1/professionals/me')
        .set(bearer(pro.accessToken))
        .expect(200);
      expect(after.body.isVerified).toBe(false);

      await t
        .http()
        .delete(`/api/v1/professionals/me/credentials/${uploaded.body.id}`)
        .set(bearer(pro.accessToken))
        .expect(204);
      expect(
        await t.prisma.credential.count({ where: { id: uploaded.body.id } }),
      ).toBe(0);
      const actions = (
        await t.prisma.auditLog.findMany({
          where: { entityId: uploaded.body.id },
        })
      ).map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining([
          'credential.upload',
          'credential.review',
          'credential.file_access',
          'credential.delete',
        ]),
      );
    });

    it('forbids non-admins from the review queue', async () => {
      const pro = await createProfessional(t);
      const res = await t
        .http()
        .get('/api/v1/admin/credentials')
        .set(bearer(pro.accessToken))
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });
  },
);
