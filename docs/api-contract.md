# CuraYa API contract (v1) — source of truth for curaya-backend and curaya-app

Base URL: `/api/v1`. JSON everywhere except the credential upload (multipart).
Dates: ISO 8601 UTC strings in JSON. Business timezone: `America/Bogota` (UTC-05:00, no DST).
Times of day (availability): `"HH:mm"` strings in Bogota local time. Dates for slots: `YYYY-MM-DD` (Bogota).
Money: integer COP (`priceCop`). Roles: `client` | `professional` | `admin`.

## Conventions

- Auth: `Authorization: Bearer <accessToken>`. Access token TTL 15 min, refresh token TTL 30 days.
- Errors always have this shape:
  ```json
  { "statusCode": 409, "code": "SLOT_TAKEN", "message": "Human readable (Spanish)", "details": {} }
  ```
  Codes: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `INVALID_CREDENTIALS` (401), `FORBIDDEN` (403),
  `NOT_FOUND` (404), `EMAIL_TAKEN` (409), `SLOT_TAKEN` (409), `ALREADY_REVIEWED` (409),
  `PROFILE_EXISTS` (409), `PROFILE_REQUIRED` (422), `SLOT_UNAVAILABLE` (422),
  `BOOKING_TRANSITION_INVALID` (422), `REVIEW_NOT_ALLOWED` (422), `CREDENTIAL_NOT_EDITABLE` (422),
  `FILE_INVALID` (400), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).
  `details` is optional; for `VALIDATION_ERROR` it is `{ "fields": { "<path>": "<message>" } }`.
- Pagination: query `page` (default 1) and `pageSize` (default 20, max 50); response
  `{ "items": [...], "total": n, "page": n, "pageSize": n }`.

## Shared shapes

```ts
type User = {
  id: string; email: string; role: 'client' | 'professional' | 'admin';
  firstName: string; lastName: string; phoneWhatsapp: string | null; whatsappOptIn: boolean;
  professionalId: string | null; // set when role=professional and profile exists
};
type AuthResponse = { accessToken: string; refreshToken: string; user: User };
type Specialty = { id: number; name: string };
type Category = { id: number; name: string; slug: string };
type Rating = { average: number | null; count: number }; // average rounded to 1 decimal
type CredentialType = 'degree' | 'specialization' | 'certificate' | 'license';
type Credential = {
  id: string; type: CredentialType; title: string; institution: string; issuedYear: number;
  status: 'pending' | 'approved' | 'rejected'; rejectionReason: string | null; createdAt: string;
};
type PublicCredential = Pick<Credential, 'id' | 'type' | 'title' | 'institution' | 'issuedYear'>;
type Modality = 'in_person' | 'home_visit' | 'telehealth';
type Service = {
  id: string; categoryId: number; title: string; description: string; priceCop: number;
  durationMin: number; modality: Modality; isActive: boolean;
};
type ProfessionalSummary = {
  id: string; firstName: string; lastName: string; city: string; specialty: Specialty;
  isVerified: boolean; photoUrl: string | null; rating: Rating;
};
type ServiceListItem = Omit<Service, 'categoryId'> & { category: Category; professional: ProfessionalSummary };
type BookingStatus = 'scheduled' | 'confirmed' | 'cancelled' | 'completed' | 'no_show';
type Booking = {
  id: string; startAt: string; endAt: string; status: BookingStatus; address: string | null; notes: string | null;
  service: { id: string; title: string; modality: Modality; priceCop: number };
  professional: { id: string; firstName: string; lastName: string };
  client: { id: string; firstName: string; lastName: string; phoneWhatsapp: string | null };
  hasReview: boolean; createdAt: string;
};
type Review = { id: string; rating: number; comment: string | null; clientFirstName: string; createdAt: string };
```

## Phase F1 — Identity

| Method & path | Auth | Body / query | Response |
|---|---|---|---|
| `POST /auth/register` | public | `{ email, password (8-72 chars, ≥1 letter and ≥1 digit), firstName, lastName, role: 'client'\|'professional', phoneWhatsapp?: string (E.164, e.g. +573001234567), whatsappOptIn: boolean, dataConsent: true }` | 201 `AuthResponse`. `dataConsent` must be literally `true` (else `VALIDATION_ERROR`). Email is lowercased/trimmed. `EMAIL_TAKEN` if exists. `admin` cannot self-register. |
| `POST /auth/login` | public | `{ email, password }` | 200 `AuthResponse`; `INVALID_CREDENTIALS` for unknown email, wrong password or inactive user (same message). |
| `POST /auth/refresh` | public | `{ refreshToken }` | 200 `AuthResponse` (rotated tokens); `UNAUTHORIZED` if invalid/expired. |
| `GET /me` | any | — | 200 `User` |
| `PATCH /me` | any | `{ firstName?, lastName?, phoneWhatsapp?, whatsappOptIn? }` | 200 `User` |
| `PUT /me/push-token` | any | `{ token: string }` (Expo push token) | 204 |

Rate limit: auth endpoints 10 requests/minute per IP → `RATE_LIMITED`.
Audit: register, login success, login failure, profile update are written to `audit_logs`.
Admin users are created by a seed script from `ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars.

## Phase F2 — Professional profile and credentials

| Method & path | Auth | Body / query | Response |
|---|---|---|---|
| `GET /specialties` | public | — | 200 `Specialty[]` (sorted by name) |
| `POST /professionals/me` | professional | `{ specialtyId, licenseNumber, city, bio? (≤1000) }` | 201 `ProfessionalProfile`; `PROFILE_EXISTS` if already created |
| `GET /professionals/me` | professional | — | 200 `ProfessionalProfile`; 404 `NOT_FOUND` if not created yet |
| `PATCH /professionals/me` | professional | same fields, all optional | 200 `ProfessionalProfile` |
| `POST /professionals/me/credentials` | professional | multipart: `file` (PDF/JPEG/PNG, ≤5 MB, checked by magic bytes), `type`, `title`, `institution`, `issuedYear` | 201 `Credential` (status `pending`); `PROFILE_REQUIRED` without profile; `FILE_INVALID` |
| `GET /professionals/me/credentials` | professional | — | 200 `Credential[]` newest first |
| `DELETE /professionals/me/credentials/:id` | professional | — | 204; only when `pending` or `rejected` (else `CREDENTIAL_NOT_EDITABLE`) |
| `GET /admin/credentials` | admin | `?status=pending\|approved\|rejected` (default pending) + pagination | 200 page of `Credential & { professional: { id, firstName, lastName, licenseNumber, specialty: Specialty } }` oldest first |
| `GET /admin/credentials/:id/file-url` | admin | — | 200 `{ url, expiresAt }` signed URL valid 5 minutes |
| `PATCH /admin/credentials/:id` | admin | `{ status: 'approved'\|'rejected', rejectionReason? }` (required when rejected) | 200 `Credential`; recomputes `professionals.is_verified` (true iff ≥1 approved credential); notifies the professional |

```ts
type ProfessionalProfile = {
  id: string; specialty: Specialty; licenseNumber: string; city: string; bio: string | null;
  photoUrl: string | null; isVerified: boolean;
};
```

Files live in a private storage bucket. Public responses NEVER include file paths or URLs.
Storage is behind a port: Supabase Storage adapter in production, local-disk adapter in development/tests
(local signed URLs served by `GET /files/:token`, HMAC-signed with expiry).

## Phase F3 — Services and availability

| Method & path | Auth | Body / query | Response |
|---|---|---|---|
| `GET /service-categories` | public | — | 200 `Category[]` |
| `GET /professionals/me/services` | professional | — | 200 `Service[]` (active and inactive) |
| `POST /professionals/me/services` | professional | `{ categoryId, title (5-120), description (20-2000), priceCop (0-10000000), durationMin (10-480, multiple of 5), modality }` | 201 `Service`; `PROFILE_REQUIRED` without profile |
| `PATCH /professionals/me/services/:id` | professional (owner) | any field above + `isActive` | 200 `Service` |
| `DELETE /professionals/me/services/:id` | professional (owner) | — | 204 (soft delete: `isActive=false`) |
| `GET /professionals/me/availability` | professional | — | 200 `AvailabilityBlock[]` |
| `PUT /professionals/me/availability` | professional | `AvailabilityBlock[]` (replaces all; blocks of the same weekday must not overlap) | 200 `AvailabilityBlock[]` |

```ts
type AvailabilityBlock = { weekday: 1|2|3|4|5|6|7; startTime: 'HH:mm'; endTime: 'HH:mm' }; // 1 = Monday
```

## Phase F4 — Marketplace search and public profiles

| Method & path | Auth | Body / query | Response |
|---|---|---|---|
| `GET /services` | public | `q?, categoryId?, specialtyId?, city?, modality?, minPrice?, maxPrice?, verifiedOnly? (true/false), sort? (relevance\|price_asc\|price_desc\|rating), page, pageSize` | 200 page of `ServiceListItem`; only active services of active users. `relevance`: verified first, then text match, then rating. `q` matches title, description, category, specialty and professional name (case/accent-insensitive). |
| `GET /services/:id` | public | — | 200 `ServiceListItem & { description }`; 404 if inactive |
| `GET /professionals/:id` | public | — | 200 `ProfessionalSummary & { bio, licenseNumber, credentials: PublicCredential[] (approved only), services: Service[] (active only) }` |
| `GET /professionals/:id/reviews` | public | pagination | 200 page of `Review` newest first |

## Phase F5 — Bookings

| Method & path | Auth | Body / query | Response |
|---|---|---|---|
| `GET /professionals/:id/slots` | public | `serviceId, date (YYYY-MM-DD)` | 200 `{ startAt, endAt }[]`: slots of the service duration inside availability blocks for that weekday, stepping by the duration, excluding past times (+1 h lead time) and overlaps with non-cancelled bookings. Max 60 days ahead. |
| `POST /bookings` | client | `{ serviceId, startAt, address? (required for home_visit), notes? (≤500) }` | 201 `Booking` status `scheduled`; `SLOT_UNAVAILABLE` if not a valid slot; `SLOT_TAKEN` on overlap (DB exclusion constraint). Creates `h24`/`h2` reminders when still in the future; notifies the professional. |
| `GET /bookings/me` | client or professional | `scope=upcoming\|past` (default upcoming) + pagination | 200 page of `Booking` (client: own; professional: own agenda). upcoming = startAt ≥ now and not cancelled, ascending; past = the rest, descending. |
| `GET /bookings/:id` | participant or admin | — | 200 `Booking` |
| `PATCH /bookings/:id/status` | participant | `{ status, comment? }` | 200 `Booking`; writes `booking_status_history`; notifies the other party. |

Allowed transitions:
- client: `scheduled|confirmed → cancelled` (only before startAt)
- professional: `scheduled → confirmed`, `scheduled|confirmed → cancelled` (before startAt),
  `scheduled|confirmed → completed|no_show` (only after startAt)
- anything else → `BOOKING_TRANSITION_INVALID`.

## Phase F6 — Notifications

- Queue `reminders` (BullMQ on Redis, `REDIS_URL`). Delayed jobs with `jobId = reminder.id`, enqueued after the booking commit.
  Worker re-checks the booking: skip (`skipped`) if cancelled or if `startAt` changed; otherwise send.
  Attempts 3 with exponential backoff; persists `status`, `attempts`, `sentAt`, `errorMessage`.
- A periodic sweeper (every 5 min) re-enqueues `pending` reminders whose job is missing (covers Redis failures after commit).
- Channels behind ports: WhatsApp Cloud API (template message; only if `whatsappOptIn` and phone set) and Expo Push.
  Without credentials (dev/test) the adapters log instead of sending.
- Event notifications (push): credential reviewed → professional; booking created → professional;
  booking status changed → the other party.
- Push `data` payload (the app routes on it): booking created / booking status changed →
  `{ bookingId: string, url: '/bookings/<bookingId>' }`; credential reviewed → `{ credentialId: string }`.
  Reminder pushes carry the same booking payload.
- Worker runs as a separate process: `node dist/worker.js` (Render background worker).

## Phase F7 — Reviews

| Method & path | Auth | Body | Response |
|---|---|---|---|
| `POST /bookings/:id/review` | client (owner) | `{ rating: 1-5 integer, comment? (≤500) }` | 201 `Review`; `REVIEW_NOT_ALLOWED` unless booking `completed`; `ALREADY_REVIEWED` on second attempt |

Rating aggregates (`average`, `count`) appear in `ProfessionalSummary` and drive `sort=rating`.

## Seed data (development and production)

Specialties: Medicina general, Enfermería, Fisioterapia, Psicología, Nutrición y dietética, Odontología,
Pediatría, Ginecología, Dermatología, Terapia respiratoria.
Categories: Consulta general (consulta-general), Procedimientos de enfermería (enfermeria),
Terapia física (terapia-fisica), Salud mental (salud-mental), Nutrición (nutricion),
Salud oral (salud-oral), Toma de muestras (toma-de-muestras), Cuidado del adulto mayor (adulto-mayor).

## Backend clarifications (interpretations implemented by curaya-backend)

These points are not spelled out above; the backend implements the most conservative reading.

- `GET` lists of the professional's own data (`/professionals/me/credentials`, `/professionals/me/services`,
  `/professionals/me/availability`) return `[]` when the profile does not exist yet; mutations answer
  `PROFILE_REQUIRED`. `GET /bookings/me` for a professional without profile returns an empty page.
- `PATCH`/`DELETE` on a service or credential that is not the caller's answer `NOT_FOUND` (no existence leak).
- An unknown `specialtyId` / `categoryId` answers `VALIDATION_ERROR` with `details.fields.<field>`.
- Malformed ids in the path (not UUID) answer `VALIDATION_ERROR` (`details.fields.id`).
- `PATCH /me`: `phoneWhatsapp: null` clears the phone; omitting it leaves it unchanged.
- `issuedYear` must be between 1950 and the current year.
- `GET /professionals/:id/slots` returns `[]` for past dates and dates beyond 60 days (Bogota calendar);
  `POST /bookings` answers `SLOT_UNAVAILABLE` for them. A `startAt` that overlaps another booking but is
  otherwise a valid slot answers `SLOT_TAKEN`.
- `POST /bookings` with an inactive or unknown service answers `NOT_FOUND`; `address` is required for
  `home_visit` (`VALIDATION_ERROR` on `address`) and stored as given for other modalities.
- `scheduled → confirmed` (professional) has no time restriction. `completed|no_show` are allowed from
  `startAt` on (`now >= startAt`); cancellations strictly before `startAt`. Cancelling marks pending
  reminders `skipped`. Admins can read any booking but cannot change its status (`FORBIDDEN`).
- `PATCH /bookings/:id/status` `comment` is limited to 255 characters (DB column).
- `POST /bookings/:id/review`: unknown booking `NOT_FOUND`; booking of another client `FORBIDDEN`;
  an already reviewed booking answers `ALREADY_REVIEWED` before checking its status.
- `PATCH /admin/credentials/:id` may re-review an already reviewed credential; `rejectionReason` is
  cleared on approval.
- Uploads larger than 5 MB are rejected by the multipart parser and also answer `FILE_INVALID` (400).
- Refresh tokens are stateless JWTs: refreshing returns a new pair, but a previous refresh token stays
  valid until it expires (no server-side revocation list in the MVP).
- Reminder pushes and WhatsApp templates are sent only to the client of the booking. The WhatsApp
  template receives 4 body parameters: client first name, service title, professional full name and the
  Bogota date-time (e.g. "lunes 7 de diciembre, 8:00 a. m.").
