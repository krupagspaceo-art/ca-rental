# Design: Substrate + Auth Slice (Slice 1)

**Status:** Approved by user (2026-05-30)
**Author:** Claude (Opus 4.7) with QA collaborator
**Project:** Space-O Car Rental Platform
**Reference docs:** `CLAUDE.md`, `memory.md`, SOW v1.0 (2025-08-07)

---

## 1. Goal

Lay the foundation that every later feature plugs into. After this slice ships, the repo has a runnable backend service (auth) with a real Postgres database, tenant scoping, JWTs, and an integration-tested happy + negative path for every endpoint. No UI yet, no other backend services yet.

A new developer can `git clone`, run **one command**, and successfully `POST /api/v1/auth/register` → `POST /api/v1/auth/login` → use the returned JWT to `GET /api/v1/auth/me`.

This is the **"architectural backbone"** option (B) chosen during brainstorming, scoped to **minimal auth** (B1 — email + password only; no social, no phone-OTP).

## 2. Scope

### In scope
- Monorepo skeleton: root tooling (TypeScript strict, ESLint, Prettier, npm workspaces, `.editorconfig`, `.gitignore`, `.env.example`, root README with one-command start).
- `packages/shared-types`: enums + types shared across future services (booking states, OTP states, error codes, money type). Stubs only — filled as features ship.
- `infra/docker/docker-compose.yml`: Postgres (dev) + Postgres (test). No Redis yet.
- `services/auth`: one runnable Express + TypeScript service implementing the endpoints below.
- Database migrations for 4 tables: `provider`, `staff_user`, `customer`, `refresh_token`.
- Repository-layer tenant scoping enforced and proven by test.
- Unit + integration tests with real Postgres. No mocked DB.
- Seed script: one demo provider + one staff user for local dev.
- Spec doc committed to `docs/superpowers/specs/` (this file).

### Out of scope (explicitly)
- Social login (Google / Apple / Facebook) — separate later slice.
- Phone-OTP login — separate later slice.
- Real email delivery for password reset — token id logged for now; real email arrives when the notifications service is built.
- `apps/mobile` (React Native) and `apps/web` (React).
- Other backend services: `fleet`, `bookings`, `payments`, `otp`, `notifications`, `reporting`.
- CI pipeline config (GitHub Actions / similar) — next slice.
- Production Dockerfile + deployment manifests — next slice.
- Redis, queues, caches.
- i18n strings (no user-facing UI yet).

## 3. Architecture

### Repository layout (files that actually exist after this slice)

```
/
├── CLAUDE.md
├── memory.md
├── README.md
├── package.json               # root, npm workspaces
├── tsconfig.base.json
├── .editorconfig
├── .gitignore
├── .env.example
├── .eslintrc.cjs
├── .prettierrc
├── docs/
│   └── superpowers/specs/2026-05-30-substrate-auth-slice-design.md
├── packages/
│   └── shared-types/
│       ├── package.json
│       ├── tsconfig.json
│       └── src/index.ts        # enums + types, mostly stubs
├── services/
│   └── auth/
│       ├── package.json
│       ├── tsconfig.json
│       ├── src/
│       │   ├── index.ts
│       │   ├── app.ts
│       │   ├── config.ts
│       │   ├── db/
│       │   │   ├── client.ts
│       │   │   └── migrations/
│       │   ├── routes/auth.ts
│       │   ├── controllers/auth.ts
│       │   ├── services/auth.service.ts
│       │   ├── repositories/
│       │   │   ├── provider.repo.ts
│       │   │   ├── staffUser.repo.ts
│       │   │   ├── customer.repo.ts
│       │   │   └── refreshToken.repo.ts
│       │   ├── middleware/
│       │   │   ├── auth.ts
│       │   │   └── error.ts
│       │   └── lib/
│       │       ├── jwt.ts
│       │       └── password.ts
│       └── tests/
│           ├── auth.integration.test.ts
│           └── tenant-isolation.test.ts
└── infra/
    └── docker/
        └── docker-compose.yml
```

### Layering inside the auth service
Per CLAUDE.md §7.2:
- **Route** → registers Express handlers, no logic.
- **Controller** → parses, validates with Zod, calls service, formats response.
- **Service** → business rules (hash password, check uniqueness, issue JWTs, rotate refresh tokens).
- **Repository** → SQL only. Every method takes `providerId` as the first argument.
- **Middleware** → JWT verification (attaches `user` + `providerId` to `req`), centralized error handler.

## 4. Tech Picks

| Concern | Choice | Why |
|---|---|---|
| Monorepo tool | npm workspaces | Built in. Zero extra deps. Re-evaluate if build times hurt. |
| Language | TypeScript strict | CLAUDE.md §6. |
| Web framework | Express 4 | CLAUDE.md §6. |
| DB driver | `pg` (node-postgres) | Mature. No surprises. |
| Migrations | `node-pg-migrate` | SQL-first. No ORM lock-in. |
| Query layer | Hand-written SQL in repositories | CLAUDE.md §2.2 — no ORM until one earns its keep. Three+1 tables don't warrant Prisma. |
| Validation | Zod | CLAUDE.md §7.2. |
| Password hashing | `argon2` | CLAUDE.md §13. |
| JWT | `jsonwebtoken` | Standard. Access 15 min, refresh 30 days. |
| Test runner | Vitest | Fast, native TS. |
| HTTP testing | supertest | Standard. |
| Dev runner | `tsx watch` | Hot reload without build step. |

## 5. API Contract

All non-error responses: `{ "data": {...} }`. All errors: `{ "error": { "code": "...", "message": "..." } }`. Versioned under `/api/v1/`.

| Method | Path | Body / Auth | Success Response |
|---|---|---|---|
| POST | `/api/v1/auth/register` | `{ providerId, email, password, role: "customer" \| "staff", firstName, lastName }` | `201 { data: { userId } }` |
| POST | `/api/v1/auth/login` | `{ providerId, email, password }` | `200 { data: { accessToken, refreshToken, user } }` |
| POST | `/api/v1/auth/refresh` | `{ refreshToken }` | `200 { data: { accessToken, refreshToken } }` (refresh is rotated) |
| POST | `/api/v1/auth/logout` | `Authorization: Bearer <jwt>` | `200 { data: { ok: true } }` (revokes the refresh token chain) |
| GET  | `/api/v1/auth/me` | `Authorization: Bearer <jwt>` | `200 { data: { user } }` |
| POST | `/api/v1/auth/password/reset-request` | `{ providerId, email }` | `200 { data: { ok: true } }` (always 200; token id logged) |
| POST | `/api/v1/auth/password/reset` | `{ resetToken, newPassword }` | `200 { data: { ok: true } }` |

### Error codes (added to `shared-types`)
- `VALIDATION_ERROR` (400) — Zod failure.
- `INVALID_CREDENTIALS` (401) — wrong email/password.
- `INVALID_TOKEN` (401) — bad / expired / revoked JWT.
- `EMAIL_ALREADY_REGISTERED` (409) — duplicate `(provider_id, email)`.
- `USER_NOT_FOUND` (404).
- `INTERNAL_ERROR` (500) — anything unhandled, logged with request id.

## 6. Data Model

All tables have `id uuid primary key`, `created_at timestamptz`, `updated_at timestamptz`.

### `provider`
- `name text not null`
- `slug text not null unique`
- `default_locale text not null check (default_locale in ('en','ar'))`

### `staff_user`
- `provider_id uuid not null references provider(id) on delete cascade`
- `email citext not null`
- `password_hash text not null`
- `first_name text not null`
- `last_name text not null`
- `role text not null check (role in ('owner','admin','staff'))`
- `unique (provider_id, email)`

### `customer`
- `provider_id uuid not null references provider(id) on delete cascade`
- `email citext not null`
- `password_hash text not null`
- `first_name text not null`
- `last_name text not null`
- `phone text null`
- `unique (provider_id, email)`

### `refresh_token` (auth plumbing)
- `user_id uuid not null`
- `user_type text not null check (user_type in ('staff','customer'))`
- `provider_id uuid not null`
- `token_hash text not null unique` *(hashed; never store the raw token)*
- `expires_at timestamptz not null`
- `revoked_at timestamptz null`
- `replaced_by_token_hash text null` *(set when rotated, for reuse-detection)*

### Tenant scoping rule
Every repository method **requires `providerId` as the first argument**. There is no `findById(id)`; only `findById(providerId, id)`. A test (`tenant-isolation.test.ts`) proves a JWT issued for provider A cannot read provider B's user even when given B's user id.

### Refresh-token rotation rule
On `/auth/refresh`: the presented refresh token is looked up by hash. If it is `revoked_at != null` or already has `replaced_by_token_hash`, the entire chain is revoked (re-use detection) and the request returns `INVALID_TOKEN`. Otherwise a new refresh token is issued and the old one is marked replaced.

## 7. Local Dev Experience

One command on a fresh machine:
```bash
npm install && npm run dev
```

`npm run dev` (root) runs:
1. `docker compose up -d postgres` (port 5432).
2. `npm -w services/auth run migrate` (applies SQL migrations).
3. `npm -w services/auth run seed` (inserts demo provider + `owner@demo.test / Passw0rd!`).
4. `npm -w services/auth run dev` (`tsx watch` on `:4000`).

### Required env vars (documented in `.env.example`)
- `DATABASE_URL`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (32-byte random strings)
- `JWT_ACCESS_TTL` (default `15m`)
- `JWT_REFRESH_TTL` (default `30d`)
- `LOG_LEVEL` (default `info`)
- `PORT` (default `4000`)

Boot-time Zod validation of env → fail fast with a readable message if anything is missing.

## 8. Testing

Per CLAUDE.md §12.

### Unit tests
Pure functions only:
- `lib/password.ts` (hash, verify).
- `lib/jwt.ts` (sign, verify, expiry handling).
- Zod schemas.

### Integration tests (real Postgres)
A separate `postgres_test` service in docker-compose; isolated database. Each test file truncates affected tables. No mocked DB.

- `auth.integration.test.ts` — for each endpoint:
  - happy path with assertions on response shape.
  - negatives:
    - register: duplicate `(providerId, email)` → 409.
    - login: wrong password → 401; unknown email → 401.
    - refresh: reused refresh token → 401 *and* whole chain revoked.
    - refresh: expired token → 401.
    - logout: missing/invalid JWT → 401.
    - me: missing/invalid JWT → 401.
    - all endpoints: invalid Zod payload → 400.
- `tenant-isolation.test.ts` — provider A's JWT cannot read provider B's user (`/me`, `/refresh`, `/logout` all fail).

### Not in this slice
- No e2e (Playwright) — no UI yet.
- No load / perf tests.

## 9. Security Posture for This Slice

- Passwords hashed with argon2id; cost params set in config.
- Refresh tokens stored **hashed**: the raw token is a 256-bit random string; we store `HMAC-SHA256(serverPepper, rawToken)` in `refresh_token.token_hash`. The raw token leaves the server exactly once — in the response that creates it.
- JWT secrets loaded from env; never default values.
- No PII in logs. The password-reset stub logs only a token id (uuid), not the reset token itself.
- TLS termination assumed at the reverse proxy in higher environments; the service does not bind to TLS locally.
- Rate limiting: **deferred** to a later slice. Documented as a known gap.

## 10. Definition of Done

- [ ] Fresh-clone bootstrap: `git clone && npm install && npm run dev` works on macOS + Linux.
- [ ] All 7 endpoints return documented shapes for happy + every listed negative case.
- [ ] `npm test` green across the workspace.
- [ ] `npm run lint` clean (no warnings).
- [ ] `npm run typecheck` clean (no `any`, no `@ts-ignore` without a reason comment).
- [ ] `tenant-isolation.test.ts` proves cross-tenant access fails.
- [ ] `.env.example` committed; real `.env` ignored.
- [ ] README documents the one-command start.
- [ ] No secrets, no PII, no plaintext tokens in logs (`grep`-checked manually before merge).
- [ ] This spec doc committed under `docs/superpowers/specs/`.

## 11. Known Gaps / Deferred Items

These are real obligations from the SOW or CLAUDE.md that we are *intentionally* leaving for later slices, not forgetting:

| Gap | Lands in slice |
|---|---|
| Social login (Google / Apple / Facebook) | Auth-extensions slice |
| Phone-OTP login | Auth-extensions slice |
| Real email delivery for password reset | Notifications service slice |
| Rate limiting on auth endpoints | Hardening slice |
| CI pipeline (typecheck / lint / test) | Infra slice |
| Production Dockerfile + deployment | Infra slice |
| Observability (structured logs with request ids, metrics) | Hardening slice |
| `apps/web` (provider dashboard) | Web slice 1 |
| `apps/mobile` (customer app) | Mobile slice 1 |
| Other services (fleet, bookings, payments, otp, notifications, reporting) | Per their respective slices |

## 12. Open Questions That Do NOT Block This Slice

These are tracked in `memory.md` §Open Questions and `CLAUDE.md` §18. None of them block the substrate + auth slice because:

- **Mobile framework (RN vs Flutter):** no mobile code in this slice.
- **DB (Postgres vs Mongo):** locked to Postgres for this slice; if Mongo is later required for *some* services, this auth service can stay on Postgres.
- **Payment gateway specifics:** no payments in this slice.
- **Lock box vendor:** no OTP in this slice.
- **SMS provider:** no SMS in this slice.

## 13. Approval Trail

- 2026-05-30 — Scaffolding strategy: Option B (Architectural Backbone) approved.
- 2026-05-30 — Auth scope: B1 (Minimal, email + password only) approved.
- 2026-05-30 — Section 1 (Scope) approved.
- 2026-05-30 — Section 2 (Repo layout, tech picks, API contract, data model) approved.
- 2026-05-30 — Section 3 (Local dev, testing, DoD) approved.
- 2026-05-30 — Full design approved; written to this file.

---

*Next step after user reviews this file: invoke the `superpowers:writing-plans` skill to produce the implementation plan.*
