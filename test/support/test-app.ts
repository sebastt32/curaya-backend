import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { seedCatalog } from '../../src/modules/catalog/catalog.seed.js';
import { PrismaService } from '../../src/shared/prisma/prisma.service.js';

export type TestApp = {
  app: INestApplication<App>;
  prisma: PrismaService;
  http: () => ReturnType<typeof request>;
};

export async function createTestApp(
  customize: (builder: TestingModuleBuilder) => TestingModuleBuilder = (b) => b,
): Promise<TestApp> {
  const moduleRef = await customize(Test.createTestingModule({ imports: [AppModule] })).compile();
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
): Promise<{ accessToken: string; refreshToken: string; user: { id: string; email: string } }> {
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
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body;
}

export function bearer(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}
