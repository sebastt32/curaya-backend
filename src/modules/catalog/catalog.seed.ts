import type { PrismaClient } from '../../generated/prisma/client.js';
import { PasswordHasher } from '../auth/password-hasher.js';

/** Seed data from the API contract (docs/api-contract.md › Seed data). */
export const SPECIALTIES = [
  'Medicina general',
  'Enfermería',
  'Fisioterapia',
  'Psicología',
  'Nutrición y dietética',
  'Odontología',
  'Pediatría',
  'Ginecología',
  'Dermatología',
  'Terapia respiratoria',
] as const;

export const CATEGORIES = [
  { name: 'Consulta general', slug: 'consulta-general' },
  { name: 'Procedimientos de enfermería', slug: 'enfermeria' },
  { name: 'Terapia física', slug: 'terapia-fisica' },
  { name: 'Salud mental', slug: 'salud-mental' },
  { name: 'Nutrición', slug: 'nutricion' },
  { name: 'Salud oral', slug: 'salud-oral' },
  { name: 'Toma de muestras', slug: 'toma-de-muestras' },
  { name: 'Cuidado del adulto mayor', slug: 'adulto-mayor' },
] as const;

type SeedPrisma = Pick<PrismaClient, 'specialty' | 'serviceCategory' | 'user'>;

/** Idempotent: upserts specialties by name and categories by slug. */
export async function seedCatalog(prisma: SeedPrisma): Promise<void> {
  for (const name of SPECIALTIES) {
    await prisma.specialty.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }
  for (const category of CATEGORIES) {
    await prisma.serviceCategory.upsert({
      where: { slug: category.slug },
      update: { name: category.name },
      create: category,
    });
  }
}

export type AdminSeedResult = 'created' | 'exists' | 'skipped';

/**
 * Creates the admin user when missing. An existing account keeps its password
 * (re-running the seed never resets credentials) but is ensured to be an
 * active admin.
 */
export async function seedAdmin(
  prisma: SeedPrisma,
  email: string | undefined,
  password: string | undefined,
  hasher = new PasswordHasher(),
): Promise<AdminSeedResult> {
  if (!email || !password) return 'skipped';
  const normalized = email.trim().toLowerCase();
  const existing = await prisma.user.findUnique({
    where: { email: normalized },
  });
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: 'admin', isActive: true },
    });
    return 'exists';
  }
  await prisma.user.create({
    data: {
      email: normalized,
      passwordHash: await hasher.hash(password),
      role: 'admin',
      firstName: 'Administrador',
      lastName: 'CuraYa',
      dataConsentAt: new Date(),
    },
  });
  return 'created';
}
