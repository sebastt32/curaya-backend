# CuraYa — Backend

API for CuraYa, a marketplace where health professionals publish their services,
upload their studies and certificates for verification, and people search and
book them.

Stack (see ADR-001): **NestJS 12 · TypeScript · Prisma 7 · PostgreSQL 15 (Supabase) ·
Redis/BullMQ (Upstash) · Render**. The mobile client lives in `curaya-app`.

## Getting started

```bash
cp .env.example .env
docker compose up -d          # local PostgreSQL 15 + Redis
npm install
npm run db:deploy             # apply migrations
npm run start:dev
```

- Liveness: `GET /api/v1/health`
- Readiness (database): `GET /api/v1/health/ready`
- OpenAPI docs: `http://localhost:3000/api/docs`

## Scripts

| Script | Purpose |
|---|---|
| `npm run start:dev` | Run the API with watch mode |
| `npm test` / `npm run test:e2e` | Unit / end-to-end tests (Vitest + Supertest) |
| `npm run typecheck` · `npm run lint` | Static checks |
| `npm run db:migrate` | Create a new migration in development |
| `npm run db:deploy` | Apply pending migrations |

## Project structure

Modules are organized by business capability (screaming architecture):

```
src/
├── config/          environment validation (fails fast at boot)
├── modules/         one folder per capability: health, auth, professionals,
│                    credentials, services, search, bookings, reviews, ...
├── shared/prisma/   database access
└── generated/       Prisma client (generated, not committed)
prisma/
├── schema.prisma    MVP data model
└── migrations/      SQL migrations
```

## Data rules enforced by the database

The initial migration adds constraints that Prisma cannot express:

- `bookings_no_overlap`: a professional cannot hold two active (non-cancelled)
  bookings that overlap in time. Concurrent requests are resolved by PostgreSQL.
- Ratings from 1 to 5, valid time ranges, non-negative prices, and a mandatory
  reason when a credential is rejected.

## Data protection (Ley 1581 de 2012)

- Credential files are stored in a **private** bucket and served to admins only
  through short-lived signed URLs. Public profiles expose only title,
  institution, year and verification status.
- Users record explicit data-processing consent (`data_consent_at`) and WhatsApp
  opt-in. Sensitive operations are written to `audit_logs`.

## Roadmap

| Phase | Scope |
|---|---|
| F0 | Foundations: project base, data model, CI, deployment config ✅ |
| F1 | Identity: registration, login (JWT), roles, consent, audit |
| F2 | Professional profiles and credential verification |
| F3 | Service publishing and catalog |
| F4 | Marketplace search |
| F5 | Bookings and availability |
| F6 | Notifications (BullMQ, WhatsApp, push) |
| F7 | Reviews |
| F8 | Hardening and release |
