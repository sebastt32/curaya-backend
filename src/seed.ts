import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client.js';
import { seedAdmin, seedCatalog } from './modules/catalog/catalog.seed.js';

/** `npm run db:seed`: catalog (specialties, categories) and the admin user. */
async function main(): Promise<void> {
  const connectionString = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL is required');
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminPassword && adminPassword.length < 12) {
    throw new Error('ADMIN_PASSWORD must have at least 12 characters');
  }
  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
  });
  try {
    await seedCatalog(prisma);
    const admin = await seedAdmin(
      prisma,
      process.env.ADMIN_EMAIL,
      adminPassword,
    );
    console.log(`Seed done: catalog upserted, admin ${admin}.`);
  } finally {
    await prisma.$disconnect();
  }
}

await main();
