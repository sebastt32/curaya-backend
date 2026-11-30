import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import {
  seedAdmin,
  seedCatalog,
} from '../../src/modules/catalog/catalog.seed.js';
import { PrismaService } from '../../src/shared/prisma/prisma.service.js';

export type TestApp = {
  app: INestApplication<App>;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
};

export async function createTestApp(
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestApp> {
  const moduleRef = await customize(
    Test.createTestingModule({ imports: [AppModule] }),
  ).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(app);
  await app.init();
  const prisma = app.get(PrismaService);
  await seedCatalog(prisma);
  return { app, prisma, http: () => request(app.getHttpServer()) };
}

let counter = 0;

/** Registers a user through the API and returns its tokens. */
export async function registerUser(
  t: TestApp,
  role: 'client' | 'professional',
  overrides: Record<string, unknown> = {},
): Promise<{
  accessToken: string;
  refreshToken: string;
  user: { id: string; email: string };
}> {
  counter += 1;
  const res = await t
    .http()
    .post('/api/v1/auth/register')
    .send({
      email: `${role}${counter}-${Date.now()}@example.com`,
      password: 'secreto123',
      firstName: role === 'client' ? 'Carla' : 'Pedro',
      lastName: 'Pérez',
      role,
      phoneWhatsapp: '+573001234567',
      whatsappOptIn: true,
      dataConsent: true,
      ...overrides,
    });
  if (res.status !== 201)
    throw new Error(
      `register failed: ${res.status} ${JSON.stringify(res.body)}`,
    );
  return res.body;
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

/** Creates (or reuses) the seeded admin and logs in. */
export async function loginAdmin(t: TestApp): Promise<string> {
  await seedAdmin(t.prisma, 'admin@curaya.test', 'admin-password-123');
  const res = await t
    .http()
    .post('/api/v1/auth/login')
    .send({ email: 'admin@curaya.test', password: 'admin-password-123' });
  if (res.status !== 200) throw new Error(`admin login failed: ${res.status}`);
  return res.body.accessToken as string;
}

/** Registers a professional and creates its profile. */
export async function createProfessional(
  t: TestApp,
  profile: Record<string, unknown> = {},
  user: Record<string, unknown> = {},
): Promise<{ accessToken: string; userId: string; professionalId: string }> {
  const registered = await registerUser(t, 'professional', user);
  const specialty = await t.prisma.specialty.findFirstOrThrow({
    where: { name: 'Fisioterapia' },
  });
  const res = await t
    .http()
    .post('/api/v1/professionals/me')
    .set(bearer(registered.accessToken))
    .send({
      specialtyId: specialty.id,
      licenseNumber: 'RM-12345',
      city: 'Bogotá',
      ...profile,
    });
  if (res.status !== 201)
    throw new Error(
      `profile failed: ${res.status} ${JSON.stringify(res.body)}`,
    );
  return {
    accessToken: registered.accessToken,
    userId: registered.user.id,
    professionalId: res.body.id,
  };
}

export const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n',
);
