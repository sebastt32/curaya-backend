# CuraYa — Backend

API for CuraYa, a marketplace where health professionals publish their services,
upload their studies and certificates for verification, and people search and
book them. The mobile client lives in `curaya-app`.

Stack: **NestJS 12 · TypeScript · Prisma 7 · PostgreSQL 15 (Supabase) ·
Redis/BullMQ (Upstash) · Render**.

The API contract shared with the app is [`docs/api-contract.md`](docs/api-contract.md)
(single source of truth). Interactive OpenAPI docs: `http://localhost:3000/api/docs`.

## Getting started

```bash
cp .env.example .env          # then set JWT secrets (openssl rand -hex 32)
docker compose up -d          # local PostgreSQL 15 + Redis
npm install
npm run db:deploy             # apply migrations
npm run build && npm run db:seed   # specialties, categories and admin user
npm run start:dev             # API on http://localhost:3000/api/v1
npm run start:worker          # reminders worker (needs REDIS_URL; run after build)
```

Without `REDIS_URL` the API still boots: the reminders queue is disabled, reminders
stay `pending` and are enqueued by the worker's sweeper once Redis is available.

## Endpoints (`/api/v1`)

| Area | Endpoints |
|---|---|
| Health | `GET /health`, `GET /health/ready` |
| Auth (10 req/min per IP, shared across all `/auth` endpoints) | `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh` |
| Me | `GET /me`, `PATCH /me`, `PUT /me/push-token` |
| Catalog | `GET /specialties`, `GET /service-categories` |
| Professional profile | `POST/GET/PATCH /professionals/me` |
| Credentials | `POST/GET /professionals/me/credentials` (multipart upload), `DELETE /professionals/me/credentials/:id` |
| Admin review | `GET /admin/credentials`, `GET /admin/credentials/:id/file-url`, `PATCH /admin/credentials/:id` |
| Services | `GET/POST /professionals/me/services`, `PATCH/DELETE /professionals/me/services/:id` |
| Availability | `GET/PUT /professionals/me/availability` |
| Marketplace | `GET /services`, `GET /services/:id`, `GET /professionals/:id`, `GET /professionals/:id/reviews` |
| Bookings | `GET /professionals/:id/slots`, `POST /bookings`, `GET /bookings/me`, `GET /bookings/:id`, `PATCH /bookings/:id/status` |
| Reviews | `POST /bookings/:id/review` |
| Files (local storage only) | `GET /files/:token` (HMAC-signed, expiring) |

Errors always have the shape `{ statusCode, code, message, details? }` (codes in the contract).

## Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | PostgreSQL (Supabase pooled URL in production) |
| `DIRECT_URL` | prod | Direct connection for migrations and seed |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | yes | ≥ 32 chars each, must differ (enforced at boot; access 15 min, refresh 30 days) |
| `API_DOCS_ENABLED` | no | Serve Swagger at `/api/docs`; defaults to `true` except in production |
| `CORS_ORIGINS` | no | Comma-separated allowed origins |
| `AUTH_RATE_LIMIT_PER_MINUTE` | no | Default 10 |
| `PUBLIC_BASE_URL` | no | Public API origin (local signed file URLs) |
| `STORAGE_DRIVER` | prod | `local` (default) or `supabase`; must be `supabase` when `NODE_ENV=production` (API and worker) |
| `STORAGE_LOCAL_DIR`, `FILE_URL_SECRET` | no | Local storage folder and optional HMAC secret |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_BUCKET` | with `supabase` | Private bucket (default `credentials`) |
| `REDIS_URL` | worker; API optional | BullMQ (Upstash: `rediss://…`) |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANGUAGE` | no | WhatsApp Cloud API; logs instead of sending when unset |
| `EXPO_ACCESS_TOKEN` | no | Expo push; pushes are sent in production or when this is set |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | seed | Admin created by `npm run db:seed` (password ≥ 12 chars, never reset by re-seeding) |

## Scripts

| Script | Purpose |
|---|---|
| `npm run start:dev` | API with watch mode |
| `npm run start:prod` / `npm run start:worker` | Built API (`dist/main.js`) / worker (`dist/worker.js`) |
| `npm test` | Unit tests (mocked Prisma and ports) |
| `npm run test:e2e` | E2E tests; DB-backed suites run when `DATABASE_URL` is reachable (always in CI), the worker suite when `E2E_REDIS_URL` is set |
| `npm run typecheck` · `npm run lint` · `npm run build` | Static checks and build |
| `npm run db:migrate` / `npm run db:deploy` | Create (dev) / apply migrations |
| `npm run db:seed` | Idempotent seed: specialties, categories, admin |

## Project structure (screaming architecture)

```
src/
├── main.ts / worker.ts      API and background worker entrypoints
├── config/                  environment validation (fails fast at boot)
├── modules/                 one folder per capability
│   ├── auth, users, audit           identity, JWT, roles, audit trail
│   ├── professionals, credentials   profiles and credential verification
│   ├── storage                      FileStorage port: local disk / Supabase adapters
│   ├── catalog, services, availability
│   ├── search                       marketplace search and public profiles
│   ├── bookings                     slots, bookings, transitions (pure rules in slots.ts, booking-transitions.ts)
│   ├── notifications                ports + adapters: Expo push, WhatsApp, BullMQ queue, worker processor, sweeper
│   └── reviews                      reviews and rating aggregates
├── shared/                  errors filter, validation pipe, pagination, Bogota time, Prisma
└── generated/               Prisma client (generated, not committed)
```

Business rules live in services and pure functions that are tested without HTTP;
controllers only map HTTP to them. External systems sit behind ports.

## Data rules enforced by the database

- `bookings_no_overlap`: a professional cannot hold two active (non-cancelled)
  overlapping bookings. Concurrent requests are resolved by PostgreSQL: one gets
  201, the other `409 SLOT_TAKEN` (deadlocks between them are retried).
- Ratings 1–5, valid time ranges, non-negative prices and a mandatory reason when
  a credential is rejected.

## Data protection (Ley 1581 de 2012)

- Credential files are stored in a **private** bucket and served to admins only
  through 5-minute signed URLs. Public responses never include file paths.
- Users give explicit data-processing consent (`data_consent_at`) and WhatsApp
  opt-in. Auth events, profile changes, credential uploads/reviews/file access,
  booking creation and status changes, and reviews are written to `audit_logs`
  (field names only, never secrets or file contents).
- No secrets in code; `.env.example` holds placeholders only.

## Deployment (Render)

`render.yaml` defines the `curaya-api` web service (runs migrations and the seed
before each deploy) and the `curaya-worker` background worker (`node dist/worker.js`).
Set the secrets listed above in the Render dashboard.
