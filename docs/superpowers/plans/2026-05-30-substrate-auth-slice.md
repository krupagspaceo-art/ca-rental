# Substrate + Auth Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the monorepo skeleton and a runnable, integration-tested `auth` backend service (Express + TypeScript + Postgres) with tenant-scoped JWT auth, so a fresh clone can `register → login → use JWT on /me`.

**Architecture:** npm-workspaces monorepo. One `auth` service layered Route → Controller → Service → Repository (per `CLAUDE.md §7.2`). Hand-written SQL via `pg`, migrations via `node-pg-migrate`, request validation via Zod. Every repository method takes `providerId` first to enforce tenant isolation. Refresh tokens are random 256-bit strings stored as HMAC-SHA256 hashes with rotation + reuse-detection.

**Tech Stack:** TypeScript (strict), Express 4, `pg`, `node-pg-migrate`, Zod, `argon2`, `jsonwebtoken`, Vitest, supertest, `tsx`, Docker Compose (Postgres dev + test).

**Reference spec:** `docs/superpowers/specs/2026-05-30-substrate-auth-slice-design.md`

---

## File Structure

```
/
├── package.json                      # root, npm workspaces + scripts
├── tsconfig.base.json
├── .editorconfig
├── .gitignore
├── .env.example
├── .eslintrc.cjs
├── .prettierrc
├── README.md
├── packages/shared-types/
│   ├── package.json
│   ├── tsconfig.json
│   └── src/index.ts                  # enums + error codes + types
├── services/auth/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   ├── src/
│   │   ├── index.ts                  # server bootstrap
│   │   ├── app.ts                    # express app (testable, no listen)
│   │   ├── config.ts                 # Zod-validated env
│   │   ├── db/client.ts              # pg Pool
│   │   ├── lib/password.ts           # argon2 hash/verify
│   │   ├── lib/jwt.ts                # sign/verify access + refresh
│   │   ├── lib/refreshToken.ts       # generate raw + hash (HMAC)
│   │   ├── repositories/{provider,staffUser,customer,refreshToken}.repo.ts
│   │   ├── services/auth.service.ts
│   │   ├── controllers/auth.controller.ts
│   │   ├── routes/auth.routes.ts
│   │   ├── middleware/{auth,error}.ts
│   │   └── schemas/auth.schemas.ts   # Zod request schemas
│   ├── migrations/                   # node-pg-migrate SQL-ish JS
│   ├── scripts/seed.ts
│   └── tests/
│       ├── helpers/db.ts             # truncate + test pool
│       ├── unit/password.test.ts
│       ├── unit/jwt.test.ts
│       ├── unit/schemas.test.ts
│       ├── auth.integration.test.ts
│       └── tenant-isolation.test.ts
└── infra/docker/docker-compose.yml
```

---

## Task 1: Root monorepo tooling

**Files:**
- Create: `package.json`, `tsconfig.base.json`, `.editorconfig`, `.gitignore`, `.prettierrc`, `.eslintrc.cjs`, `.env.example`, `README.md`

- [ ] **Step 1: Initialize git (repo is not yet a git repo)**

Run:
```bash
git init && git add -A && git commit -m "chore: snapshot docs before scaffolding" --allow-empty
```
Expected: a repo with the existing `docs/`, `CLAUDE.md`, `memory.md` committed.

- [ ] **Step 2: Create root `package.json`**

```json
{
  "name": "car-rental-platform",
  "private": true,
  "workspaces": ["packages/*", "services/*"],
  "scripts": {
    "build": "tsc -b",
    "typecheck": "tsc -b --noEmit || tsc -b",
    "lint": "eslint . --max-warnings=0",
    "format": "prettier --write .",
    "test": "npm run test --workspaces --if-present",
    "db:up": "docker compose -f infra/docker/docker-compose.yml up -d postgres",
    "dev": "npm -w services/auth run migrate && npm -w services/auth run seed && npm -w services/auth run dev"
  },
  "devDependencies": {
    "@typescript-eslint/eslint-plugin": "^7.18.0",
    "@typescript-eslint/parser": "^7.18.0",
    "eslint": "^8.57.0",
    "prettier": "^3.3.3",
    "typescript": "^5.5.4"
  }
}
```

- [ ] **Step 3: Create `tsconfig.base.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "lib": ["ES2022"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "declaration": true,
    "composite": true,
    "sourceMap": true
  }
}
```

- [ ] **Step 4: Create `.gitignore`**

```
node_modules/
dist/
*.tsbuildinfo
.env
.env.local
coverage/
```

- [ ] **Step 5: Create `.editorconfig`**

```
root = true
[*]
charset = utf-8
indent_style = space
indent_size = 2
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
```

- [ ] **Step 6: Create `.prettierrc`**

```json
{
  "singleQuote": true,
  "semi": true,
  "trailingComma": "all",
  "printWidth": 100
}
```

- [ ] **Step 7: Create `.eslintrc.cjs`**

```js
module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 2022, sourceType: 'module' },
  plugins: ['@typescript-eslint'],
  extends: ['eslint:recommended', 'plugin:@typescript-eslint/recommended'],
  env: { node: true, es2022: true },
  ignorePatterns: ['dist/', 'node_modules/', '*.cjs'],
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  },
};
```

- [ ] **Step 8: Create root `.env.example`**

```
# Auth service
# Point these at any running Postgres 16. The two databases live on one instance:
#  - Local Homebrew Postgres: postgres://<your-os-user>@localhost:5432/<db>
#  - Docker compose (infra/docker/docker-compose.yml): postgres://postgres:postgres@localhost:5432/<db>
DATABASE_URL=postgres://postgres:postgres@localhost:5432/car_rental
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/car_rental_test
JWT_ACCESS_SECRET=replace-with-32-byte-random-string-aaaaaaaa
JWT_REFRESH_SECRET=replace-with-32-byte-random-string-bbbbbbbb
REFRESH_TOKEN_PEPPER=replace-with-32-byte-random-string-cccccccc
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=30d
LOG_LEVEL=info
PORT=4000
```

- [ ] **Step 9: Create `README.md`**

````markdown
# Car Rental Platform

White-label, OTP-driven car rental platform. See `CLAUDE.md` for the project guide.

## Local dev (one command)

```bash
cp .env.example .env   # then fill secrets, or keep dev defaults
npm install
npm run dev
```

This starts Postgres (dev + test) in Docker, runs migrations, seeds a demo provider, and boots the auth service on `:4000`.

Demo login: `owner@demo.test` / `Passw0rd!`

## Test

```bash
npm test
```
````

- [ ] **Step 10: Install and commit**

Run:
```bash
npm install
git add -A && git commit -m "chore: root monorepo tooling (workspaces, ts, eslint, prettier)"
```
Expected: `node_modules/` populated, no errors.

---

## Task 2: shared-types package

**Files:**
- Create: `packages/shared-types/package.json`, `packages/shared-types/tsconfig.json`, `packages/shared-types/src/index.ts`

- [ ] **Step 1: Create `packages/shared-types/package.json`**

```json
{
  "name": "@car-rental/shared-types",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "exports": { ".": { "types": "./dist/index.d.ts", "default": "./dist/index.js" } },
  "scripts": { "build": "tsc -b" }
}
```

- [ ] **Step 2: Create `packages/shared-types/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src" },
  "include": ["src"]
}
```

- [ ] **Step 3: Create `packages/shared-types/src/index.ts`**

```ts
export enum BookingStatus {
  PENDING = 'PENDING',
  CONFIRMED = 'CONFIRMED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum OtpState {
  ISSUED = 'ISSUED',
  DELIVERED = 'DELIVERED',
  CONSUMED = 'CONSUMED',
  EXPIRED = 'EXPIRED',
  REGENERATED = 'REGENERATED',
}

export enum RentalPlan {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
  LONG_TERM = 'LONG_TERM',
}

export enum ErrorCode {
  VALIDATION_ERROR = 'VALIDATION_ERROR',
  INVALID_CREDENTIALS = 'INVALID_CREDENTIALS',
  INVALID_TOKEN = 'INVALID_TOKEN',
  EMAIL_ALREADY_REGISTERED = 'EMAIL_ALREADY_REGISTERED',
  USER_NOT_FOUND = 'USER_NOT_FOUND',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

export interface Money {
  amount: number; // integer minor units
  currency: string; // ISO 4217
}

export type UserType = 'staff' | 'customer';
export type StaffRole = 'owner' | 'admin' | 'staff';

export interface ApiError {
  error: { code: ErrorCode; message: string; details?: unknown };
}
export interface ApiData<T> {
  data: T;
}
```

- [ ] **Step 4: Build and commit**

Run:
```bash
npm -w @car-rental/shared-types run build && git add -A && git commit -m "feat(shared-types): enums, error codes, money + api shapes"
```
Expected: `packages/shared-types/dist/index.js` exists, build clean.

---

## Task 3: Docker Compose (Postgres dev + test)

**Files:**
- Create: `infra/docker/docker-compose.yml`

- [ ] **Step 1: Create `infra/docker/docker-compose.yml`**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: car_rental
    ports: ['5432:5432']
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U postgres']
      interval: 2s
      timeout: 3s
      retries: 20
```

> **Environment note:** This machine has no Docker but has a local Homebrew Postgres 16
> running on `:5432`. `docker-compose.yml` is committed as the canonical team/CI option,
> but local runs use the Homebrew instance with two databases (`car_rental`, `car_rental_test`)
> on the same instance. The controller created both databases before Task 5.

- [ ] **Step 2: Verify a Postgres server is reachable**

Run (uses the running local Homebrew Postgres; Docker users would `docker compose ... up -d` first):
```bash
psql "$DATABASE_URL" -c "select 1" && psql "$TEST_DATABASE_URL" -c "select 1"
```
Expected: both return `1` (databases exist and are reachable).

- [ ] **Step 3: Commit**

Run:
```bash
git add -A && git commit -m "chore(infra): committed docker-compose for postgres (team/CI option)"
```

---

## Task 4: Auth service scaffold + config

**Files:**
- Create: `services/auth/package.json`, `services/auth/tsconfig.json`, `services/auth/.env.example`, `services/auth/src/config.ts`, `services/auth/src/db/client.ts`

- [ ] **Step 1: Create `services/auth/package.json`**

```json
{
  "name": "@car-rental/auth",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -b",
    "migrate": "node-pg-migrate up -m migrations -j ts --tsconfig tsconfig.json",
    "migrate:test": "DATABASE_URL=$TEST_DATABASE_URL node-pg-migrate up -m migrations -j ts --tsconfig tsconfig.json",
    "seed": "tsx scripts/seed.ts",
    "test": "vitest run"
  },
  "dependencies": {
    "@car-rental/shared-types": "*",
    "argon2": "^0.40.3",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "jsonwebtoken": "^9.0.2",
    "pg": "^8.12.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/jsonwebtoken": "^9.0.6",
    "@types/pg": "^8.11.6",
    "@types/supertest": "^6.0.2",
    "node-pg-migrate": "^7.6.1",
    "supertest": "^7.0.0",
    "tsx": "^4.16.2",
    "vitest": "^2.0.5"
  }
}
```

- [ ] **Step 2: Create `services/auth/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": ".", "types": ["node"] },
  "include": ["src", "scripts", "tests", "migrations"],
  "references": [{ "path": "../../packages/shared-types" }]
}
```

- [ ] **Step 3: Create `services/auth/.env.example`** (mirror of root, service-local)

```
DATABASE_URL=postgres://postgres:postgres@localhost:5432/car_rental
TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/car_rental_test
JWT_ACCESS_SECRET=replace-with-32-byte-random-string-aaaaaaaa
JWT_REFRESH_SECRET=replace-with-32-byte-random-string-bbbbbbbb
REFRESH_TOKEN_PEPPER=replace-with-32-byte-random-string-cccccccc
JWT_ACCESS_TTL=15m
JWT_REFRESH_TTL=30d
LOG_LEVEL=info
PORT=4000
```

- [ ] **Step 4: Create `services/auth/src/config.ts` (Zod-validated env, fail fast)**

```ts
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().url(),
  TEST_DATABASE_URL: z.string().url().optional(),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  REFRESH_TOKEN_PEPPER: z.string().min(16),
  JWT_ACCESS_TTL: z.string().default('15m'),
  JWT_REFRESH_TTL: z.string().default('30d'),
  LOG_LEVEL: z.string().default('info'),
  PORT: z.coerce.number().default(4000),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
```

- [ ] **Step 5: Create `services/auth/src/db/client.ts`**

```ts
import { Pool } from 'pg';
import { config } from '../config.js';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? config.DATABASE_URL,
});

export type Db = Pool;
```

- [ ] **Step 6: Install workspace deps, typecheck, commit**

Run:
```bash
npm install
npm -w @car-rental/auth exec tsc -b --noEmit
git add -A && git commit -m "feat(auth): service scaffold, zod-validated config, pg pool"
```
Expected: typecheck clean.

---

## Task 5: Database migrations (4 tables)

**Files:**
- Create: `services/auth/migrations/1748563200000_init-auth.ts`

- [ ] **Step 1: Create the migration `services/auth/migrations/1748563200000_init-auth.ts`**

```ts
import type { MigrationBuilder } from 'node-pg-migrate';

export const up = (pgm: MigrationBuilder): void => {
  pgm.createExtension('pgcrypto', { ifNotExists: true });
  pgm.createExtension('citext', { ifNotExists: true });

  pgm.createTable('provider', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    name: { type: 'text', notNull: true },
    slug: { type: 'text', notNull: true, unique: true },
    default_locale: { type: 'text', notNull: true, check: "default_locale in ('en','ar')" },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('staff_user', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: {
      type: 'uuid',
      notNull: true,
      references: 'provider(id)',
      onDelete: 'CASCADE',
    },
    email: { type: 'citext', notNull: true },
    password_hash: { type: 'text', notNull: true },
    first_name: { type: 'text', notNull: true },
    last_name: { type: 'text', notNull: true },
    role: { type: 'text', notNull: true, check: "role in ('owner','admin','staff')" },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('staff_user', 'staff_user_provider_email_uk', {
    unique: ['provider_id', 'email'],
  });

  pgm.createTable('customer', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: {
      type: 'uuid',
      notNull: true,
      references: 'provider(id)',
      onDelete: 'CASCADE',
    },
    email: { type: 'citext', notNull: true },
    password_hash: { type: 'text', notNull: true },
    first_name: { type: 'text', notNull: true },
    last_name: { type: 'text', notNull: true },
    phone: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('customer', 'customer_provider_email_uk', {
    unique: ['provider_id', 'email'],
  });

  pgm.createTable('refresh_token', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    user_id: { type: 'uuid', notNull: true },
    user_type: { type: 'text', notNull: true, check: "user_type in ('staff','customer')" },
    provider_id: { type: 'uuid', notNull: true },
    token_hash: { type: 'text', notNull: true, unique: true },
    expires_at: { type: 'timestamptz', notNull: true },
    revoked_at: { type: 'timestamptz' },
    replaced_by_token_hash: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
};

export const down = (pgm: MigrationBuilder): void => {
  pgm.dropTable('refresh_token');
  pgm.dropTable('customer');
  pgm.dropTable('staff_user');
  pgm.dropTable('provider');
};
```

- [ ] **Step 2: Run migration against dev + test DBs**

Run:
```bash
npm -w @car-rental/auth run migrate
npm -w @car-rental/auth run migrate:test
```
Expected: both report the migration applied (4 tables + `pgmigrations` table created).

- [ ] **Step 3: Verify tables exist**

Run:
```bash
docker compose -f infra/docker/docker-compose.yml exec -T postgres psql -U postgres -d car_rental -c "\dt"
```
Expected: lists `provider`, `staff_user`, `customer`, `refresh_token`, `pgmigrations`.

- [ ] **Step 4: Commit**

Run:
```bash
git add -A && git commit -m "feat(auth): initial migration — provider, staff_user, customer, refresh_token"
```

---

## Task 6: `lib/password.ts` (TDD)

**Files:**
- Create: `services/auth/src/lib/password.ts`
- Test: `services/auth/tests/unit/password.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { hashPassword, verifyPassword } from '../../src/lib/password.js';

describe('password', () => {
  it('hashes then verifies the same password', async () => {
    const hash = await hashPassword('Passw0rd!');
    expect(hash).not.toBe('Passw0rd!');
    expect(await verifyPassword(hash, 'Passw0rd!')).toBe(true);
  });

  it('rejects a wrong password', async () => {
    const hash = await hashPassword('Passw0rd!');
    expect(await verifyPassword(hash, 'wrong')).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/auth exec vitest run tests/unit/password.test.ts`
Expected: FAIL — cannot find module `password.js`.

- [ ] **Step 3: Write minimal implementation `services/auth/src/lib/password.ts`**

```ts
import argon2 from 'argon2';

export const hashPassword = (plain: string): Promise<string> =>
  argon2.hash(plain, { type: argon2.argon2id });

export const verifyPassword = (hash: string, plain: string): Promise<boolean> =>
  argon2.verify(hash, plain);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/auth exec vitest run tests/unit/password.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

Run:
```bash
git add -A && git commit -m "feat(auth): argon2 password hashing + tests"
```

---

## Task 7: `lib/jwt.ts` + `lib/refreshToken.ts` (TDD)

**Files:**
- Create: `services/auth/src/lib/jwt.ts`, `services/auth/src/lib/refreshToken.ts`
- Test: `services/auth/tests/unit/jwt.test.ts`

- [ ] **Step 1: Write the failing test `services/auth/tests/unit/jwt.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { signAccessToken, verifyAccessToken } from '../../src/lib/jwt.js';
import { generateRefreshToken, hashRefreshToken } from '../../src/lib/refreshToken.js';

describe('jwt', () => {
  it('signs and verifies an access token carrying claims', () => {
    const token = signAccessToken({ sub: 'u1', providerId: 'p1', userType: 'staff' });
    const claims = verifyAccessToken(token);
    expect(claims.sub).toBe('u1');
    expect(claims.providerId).toBe('p1');
    expect(claims.userType).toBe('staff');
  });

  it('throws on a tampered token', () => {
    expect(() => verifyAccessToken('not.a.jwt')).toThrow();
  });
});

describe('refreshToken', () => {
  it('generates a random raw token and a stable hash', () => {
    const raw = generateRefreshToken();
    expect(raw).toHaveLength(64); // 32 bytes hex
    expect(hashRefreshToken(raw)).toBe(hashRefreshToken(raw));
    expect(hashRefreshToken(raw)).not.toBe(raw);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/auth exec vitest run tests/unit/jwt.test.ts`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement `services/auth/src/lib/jwt.ts`**

```ts
import jwt from 'jsonwebtoken';
import type { UserType } from '@car-rental/shared-types';
import { config } from '../config.js';

export interface AccessClaims {
  sub: string;
  providerId: string;
  userType: UserType;
}

export const signAccessToken = (claims: AccessClaims): string =>
  jwt.sign(claims, config.JWT_ACCESS_SECRET, { expiresIn: config.JWT_ACCESS_TTL });

export const verifyAccessToken = (token: string): AccessClaims => {
  const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET);
  if (typeof decoded === 'string') throw new Error('Invalid token payload');
  const { sub, providerId, userType } = decoded as jwt.JwtPayload & AccessClaims;
  if (!sub || !providerId || !userType) throw new Error('Invalid token claims');
  return { sub, providerId, userType };
};
```

- [ ] **Step 4: Implement `services/auth/src/lib/refreshToken.ts`**

```ts
import { randomBytes, createHmac } from 'node:crypto';
import { config } from '../config.js';

export const generateRefreshToken = (): string => randomBytes(32).toString('hex');

export const hashRefreshToken = (raw: string): string =>
  createHmac('sha256', config.REFRESH_TOKEN_PEPPER).update(raw).digest('hex');
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm -w @car-rental/auth exec vitest run tests/unit/jwt.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

Run:
```bash
git add -A && git commit -m "feat(auth): jwt sign/verify + hashed refresh token helpers + tests"
```

---

## Task 8: Repositories with tenant scoping

**Files:**
- Create: `services/auth/src/repositories/provider.repo.ts`, `staffUser.repo.ts`, `customer.repo.ts`, `refreshToken.repo.ts`
- Test: `services/auth/tests/helpers/db.ts`

> Repositories are exercised via the integration tests in Tasks 11–13 (real DB). This task creates them plus the test DB helper.

- [ ] **Step 1: Create test DB helper `services/auth/tests/helpers/db.ts`**

```ts
import { Pool } from 'pg';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/car_rental_test';
process.env.DATABASE_URL = url; // ensure config + client use the test DB

export const testPool = new Pool({ connectionString: url });

export const truncateAll = async (): Promise<void> => {
  await testPool.query(
    'TRUNCATE refresh_token, customer, staff_user, provider RESTART IDENTITY CASCADE',
  );
};
```

- [ ] **Step 2: Create `services/auth/src/repositories/provider.repo.ts`**

```ts
import type { Db } from '../db/client.js';

export interface ProviderRow {
  id: string;
  name: string;
  slug: string;
  default_locale: string;
}

export const providerRepo = {
  async findById(db: Db, id: string): Promise<ProviderRow | null> {
    const { rows } = await db.query<ProviderRow>(
      'SELECT id, name, slug, default_locale FROM provider WHERE id = $1',
      [id],
    );
    return rows[0] ?? null;
  },
};
```

- [ ] **Step 3: Create `services/auth/src/repositories/staffUser.repo.ts`** (every method takes `providerId` first)

```ts
import type { Db } from '../db/client.js';
import type { StaffRole } from '@car-rental/shared-types';

export interface StaffUserRow {
  id: string;
  provider_id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  role: StaffRole;
}

export const staffUserRepo = {
  async findByEmail(db: Db, providerId: string, email: string): Promise<StaffUserRow | null> {
    const { rows } = await db.query<StaffUserRow>(
      'SELECT * FROM staff_user WHERE provider_id = $1 AND email = $2',
      [providerId, email],
    );
    return rows[0] ?? null;
  },

  async findById(db: Db, providerId: string, id: string): Promise<StaffUserRow | null> {
    const { rows } = await db.query<StaffUserRow>(
      'SELECT * FROM staff_user WHERE provider_id = $1 AND id = $2',
      [providerId, id],
    );
    return rows[0] ?? null;
  },

  async create(
    db: Db,
    providerId: string,
    input: { email: string; passwordHash: string; firstName: string; lastName: string; role: StaffRole },
  ): Promise<StaffUserRow> {
    const { rows } = await db.query<StaffUserRow>(
      `INSERT INTO staff_user (provider_id, email, password_hash, first_name, last_name, role)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [providerId, input.email, input.passwordHash, input.firstName, input.lastName, input.role],
    );
    return rows[0]!;
  },
};
```

- [ ] **Step 4: Create `services/auth/src/repositories/customer.repo.ts`** (same shape, customer table)

```ts
import type { Db } from '../db/client.js';

export interface CustomerRow {
  id: string;
  provider_id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone: string | null;
}

export const customerRepo = {
  async findByEmail(db: Db, providerId: string, email: string): Promise<CustomerRow | null> {
    const { rows } = await db.query<CustomerRow>(
      'SELECT * FROM customer WHERE provider_id = $1 AND email = $2',
      [providerId, email],
    );
    return rows[0] ?? null;
  },

  async findById(db: Db, providerId: string, id: string): Promise<CustomerRow | null> {
    const { rows } = await db.query<CustomerRow>(
      'SELECT * FROM customer WHERE provider_id = $1 AND id = $2',
      [providerId, id],
    );
    return rows[0] ?? null;
  },

  async create(
    db: Db,
    providerId: string,
    input: { email: string; passwordHash: string; firstName: string; lastName: string },
  ): Promise<CustomerRow> {
    const { rows } = await db.query<CustomerRow>(
      `INSERT INTO customer (provider_id, email, password_hash, first_name, last_name)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [providerId, input.email, input.passwordHash, input.firstName, input.lastName],
    );
    return rows[0]!;
  },
};
```

- [ ] **Step 5: Create `services/auth/src/repositories/refreshToken.repo.ts`**

```ts
import type { Db } from '../db/client.js';
import type { UserType } from '@car-rental/shared-types';

export interface RefreshTokenRow {
  id: string;
  user_id: string;
  user_type: UserType;
  provider_id: string;
  token_hash: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_token_hash: string | null;
}

export const refreshTokenRepo = {
  async create(
    db: Db,
    providerId: string,
    input: { userId: string; userType: UserType; tokenHash: string; expiresAt: Date },
  ): Promise<void> {
    await db.query(
      `INSERT INTO refresh_token (provider_id, user_id, user_type, token_hash, expires_at)
       VALUES ($1,$2,$3,$4,$5)`,
      [providerId, input.userId, input.userType, input.tokenHash, input.expiresAt],
    );
  },

  async findByHash(db: Db, tokenHash: string): Promise<RefreshTokenRow | null> {
    const { rows } = await db.query<RefreshTokenRow>(
      'SELECT * FROM refresh_token WHERE token_hash = $1',
      [tokenHash],
    );
    return rows[0] ?? null;
  },

  async markReplaced(db: Db, oldHash: string, newHash: string): Promise<void> {
    await db.query(
      'UPDATE refresh_token SET replaced_by_token_hash = $2, updated_at = now() WHERE token_hash = $1',
      [oldHash, newHash],
    );
  },

  async revokeChain(db: Db, userId: string): Promise<void> {
    await db.query(
      'UPDATE refresh_token SET revoked_at = now(), updated_at = now() WHERE user_id = $1 AND revoked_at IS NULL',
      [userId],
    );
  },
};
```

- [ ] **Step 6: Typecheck and commit**

Run:
```bash
npm -w @car-rental/auth exec tsc -b --noEmit
git add -A && git commit -m "feat(auth): tenant-scoped repositories + test db helper"
```
Expected: typecheck clean.

---

## Task 9: Zod request schemas (TDD)

**Files:**
- Create: `services/auth/src/schemas/auth.schemas.ts`
- Test: `services/auth/tests/unit/schemas.test.ts`

- [ ] **Step 1: Write the failing test `services/auth/tests/unit/schemas.test.ts`**

```ts
import { describe, it, expect } from 'vitest';
import { registerSchema, loginSchema } from '../../src/schemas/auth.schemas.js';

describe('auth schemas', () => {
  it('accepts a valid staff registration', () => {
    const r = registerSchema.safeParse({
      providerId: '11111111-1111-1111-1111-111111111111',
      email: 'a@b.com',
      password: 'Passw0rd!',
      role: 'staff',
      firstName: 'A',
      lastName: 'B',
    });
    expect(r.success).toBe(true);
  });

  it('rejects a short password', () => {
    const r = registerSchema.safeParse({
      providerId: '11111111-1111-1111-1111-111111111111',
      email: 'a@b.com',
      password: 'short',
      role: 'staff',
      firstName: 'A',
      lastName: 'B',
    });
    expect(r.success).toBe(false);
  });

  it('rejects login missing email', () => {
    const r = loginSchema.safeParse({ providerId: 'x', password: 'y' });
    expect(r.success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/auth exec vitest run tests/unit/schemas.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `services/auth/src/schemas/auth.schemas.ts`**

```ts
import { z } from 'zod';

export const registerSchema = z.object({
  providerId: z.string().uuid(),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(['customer', 'staff']),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
});

export const loginSchema = z.object({
  providerId: z.string().uuid(),
  email: z.string().email(),
  password: z.string().min(1),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/auth exec vitest run tests/unit/schemas.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

Run:
```bash
git add -A && git commit -m "feat(auth): zod request schemas + tests"
```

---

## Task 10: Auth service (business logic)

**Files:**
- Create: `services/auth/src/services/auth.service.ts`

> Behavior is verified end-to-end in Task 12. This task builds the service the controller calls.

- [ ] **Step 1: Create `services/auth/src/services/auth.service.ts`**

```ts
import { ErrorCode } from '@car-rental/shared-types';
import type { UserType, StaffRole } from '@car-rental/shared-types';
import type { Db } from '../db/client.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { signAccessToken } from '../lib/jwt.js';
import { generateRefreshToken, hashRefreshToken } from '../lib/refreshToken.js';
import { staffUserRepo } from '../repositories/staffUser.repo.js';
import { customerRepo } from '../repositories/customer.repo.js';
import { refreshTokenRepo } from '../repositories/refreshToken.repo.js';

export class AuthError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

interface PublicUser {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  userType: UserType;
  providerId: string;
}

const issueTokens = async (
  db: Db,
  user: { id: string; providerId: string; userType: UserType },
): Promise<{ accessToken: string; refreshToken: string }> => {
  const accessToken = signAccessToken({
    sub: user.id,
    providerId: user.providerId,
    userType: user.userType,
  });
  const raw = generateRefreshToken();
  await refreshTokenRepo.create(db, user.providerId, {
    userId: user.id,
    userType: user.userType,
    tokenHash: hashRefreshToken(raw),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return { accessToken, refreshToken: raw };
};

export const authService = {
  async register(
    db: Db,
    input: {
      providerId: string;
      email: string;
      password: string;
      role: 'customer' | 'staff';
      firstName: string;
      lastName: string;
    },
  ): Promise<{ userId: string }> {
    const passwordHash = await hashPassword(input.password);
    try {
      if (input.role === 'staff') {
        const row = await staffUserRepo.create(db, input.providerId, {
          email: input.email,
          passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          role: 'staff' as StaffRole,
        });
        return { userId: row.id };
      }
      const row = await customerRepo.create(db, input.providerId, {
        email: input.email,
        passwordHash,
        firstName: input.firstName,
        lastName: input.lastName,
      });
      return { userId: row.id };
    } catch (e) {
      if (e instanceof Error && 'code' in e && (e as { code: string }).code === '23505') {
        throw new AuthError(ErrorCode.EMAIL_ALREADY_REGISTERED, 'Email already registered', 409);
      }
      throw e;
    }
  },

  async login(
    db: Db,
    input: { providerId: string; email: string; password: string },
  ): Promise<{ accessToken: string; refreshToken: string; user: PublicUser }> {
    const staff = await staffUserRepo.findByEmail(db, input.providerId, input.email);
    const cust = staff ? null : await customerRepo.findByEmail(db, input.providerId, input.email);
    const row = staff ?? cust;
    if (!row) throw new AuthError(ErrorCode.INVALID_CREDENTIALS, 'Invalid credentials', 401);
    const ok = await verifyPassword(row.password_hash, input.password);
    if (!ok) throw new AuthError(ErrorCode.INVALID_CREDENTIALS, 'Invalid credentials', 401);

    const userType: UserType = staff ? 'staff' : 'customer';
    const tokens = await issueTokens(db, {
      id: row.id,
      providerId: row.provider_id,
      userType,
    });
    return {
      ...tokens,
      user: {
        id: row.id,
        email: row.email,
        firstName: row.first_name,
        lastName: row.last_name,
        userType,
        providerId: row.provider_id,
      },
    };
  },

  async refresh(
    db: Db,
    rawToken: string,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const hash = hashRefreshToken(rawToken);
    const row = await refreshTokenRepo.findByHash(db, hash);
    if (!row || row.expires_at.getTime() < Date.now()) {
      throw new AuthError(ErrorCode.INVALID_TOKEN, 'Invalid token', 401);
    }
    if (row.revoked_at || row.replaced_by_token_hash) {
      // reuse detected → revoke entire chain
      await refreshTokenRepo.revokeChain(db, row.user_id);
      throw new AuthError(ErrorCode.INVALID_TOKEN, 'Invalid token', 401);
    }
    const tokens = await issueTokens(db, {
      id: row.user_id,
      providerId: row.provider_id,
      userType: row.user_type,
    });
    await refreshTokenRepo.markReplaced(db, hash, hashRefreshToken(tokens.refreshToken));
    return tokens;
  },

  async logout(db: Db, userId: string): Promise<void> {
    await refreshTokenRepo.revokeChain(db, userId);
  },

  async me(db: Db, providerId: string, userId: string, userType: UserType): Promise<PublicUser> {
    const row =
      userType === 'staff'
        ? await staffUserRepo.findById(db, providerId, userId)
        : await customerRepo.findById(db, providerId, userId);
    if (!row) throw new AuthError(ErrorCode.USER_NOT_FOUND, 'User not found', 404);
    return {
      id: row.id,
      email: row.email,
      firstName: row.first_name,
      lastName: row.last_name,
      userType,
      providerId: row.provider_id,
    };
  },
};
```

- [ ] **Step 2: Typecheck and commit**

Run:
```bash
npm -w @car-rental/auth exec tsc -b --noEmit
git add -A && git commit -m "feat(auth): auth service — register/login/refresh/logout/me with rotation"
```
Expected: typecheck clean.

---

## Task 11: Middleware, controller, routes, app wiring

**Files:**
- Create: `services/auth/src/middleware/auth.ts`, `error.ts`, `controllers/auth.controller.ts`, `routes/auth.routes.ts`, `app.ts`, `index.ts`

- [ ] **Step 1: Create `services/auth/src/middleware/error.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { AuthError } from '../services/auth.service.js';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (err: unknown, _req: Request, res: Response, _next: NextFunction): void => {
  if (err instanceof AuthError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  // eslint-disable-next-line no-console
  console.error('Unhandled error', err);
  res.status(500).json({ error: { code: ErrorCode.INTERNAL_ERROR, message: 'Internal error' } });
};
```

- [ ] **Step 2: Create `services/auth/src/middleware/auth.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { verifyAccessToken, type AccessClaims } from '../lib/jwt.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AccessClaims;
    }
  }
}

export const requireAuth = (req: Request, res: Response, next: NextFunction): void => {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: { code: ErrorCode.INVALID_TOKEN, message: 'Missing token' } });
    return;
  }
  try {
    req.user = verifyAccessToken(header.slice('Bearer '.length));
    next();
  } catch {
    res.status(401).json({ error: { code: ErrorCode.INVALID_TOKEN, message: 'Invalid token' } });
  }
};
```

- [ ] **Step 3: Create `services/auth/src/controllers/auth.controller.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { authService } from '../services/auth.service.js';
import { registerSchema, loginSchema, refreshSchema } from '../schemas/auth.schemas.js';

const validation = (res: Response, details: unknown): void => {
  res.status(400).json({ error: { code: ErrorCode.VALIDATION_ERROR, message: 'Invalid request', details } });
};

export const authController = {
  async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) return validation(res, parsed.error.flatten());
    try {
      const result = await authService.register(pool, parsed.data);
      res.status(201).json({ data: result });
    } catch (e) {
      next(e);
    }
  },

  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return validation(res, parsed.error.flatten());
    try {
      const result = await authService.login(pool, parsed.data);
      res.status(200).json({ data: result });
    } catch (e) {
      next(e);
    }
  },

  async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) return validation(res, parsed.error.flatten());
    try {
      const result = await authService.refresh(pool, parsed.data.refreshToken);
      res.status(200).json({ data: result });
    } catch (e) {
      next(e);
    }
  },

  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await authService.logout(pool, req.user!.sub);
      res.status(200).json({ data: { ok: true } });
    } catch (e) {
      next(e);
    }
  },

  async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const user = await authService.me(
        pool,
        req.user!.providerId,
        req.user!.sub,
        req.user!.userType,
      );
      res.status(200).json({ data: { user } });
    } catch (e) {
      next(e);
    }
  },
};
```

- [ ] **Step 4: Create `services/auth/src/routes/auth.routes.ts`**

```ts
import { Router } from 'express';
import { authController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';

export const authRoutes = Router();

authRoutes.post('/register', authController.register);
authRoutes.post('/login', authController.login);
authRoutes.post('/refresh', authController.refresh);
authRoutes.post('/logout', requireAuth, authController.logout);
authRoutes.get('/me', requireAuth, authController.me);
```

- [ ] **Step 5: Create `services/auth/src/app.ts`**

```ts
import express from 'express';
import { authRoutes } from './routes/auth.routes.js';
import { errorHandler } from './middleware/error.js';

export const createApp = (): express.Express => {
  const app = express();
  app.use(express.json());
  app.get('/health', (_req, res) => res.json({ data: { ok: true } }));
  app.use('/api/v1/auth', authRoutes);
  app.use(errorHandler);
  return app;
};
```

- [ ] **Step 6: Create `services/auth/src/index.ts`**

```ts
import { createApp } from './app.js';
import { config } from './config.js';

createApp().listen(config.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`auth service listening on :${config.PORT}`);
});
```

- [ ] **Step 7: Typecheck and commit**

Run:
```bash
npm -w @car-rental/auth exec tsc -b --noEmit
git add -A && git commit -m "feat(auth): middleware, controller, routes, express app + bootstrap"
```
Expected: typecheck clean.

---

## Task 12: Endpoint integration tests (real Postgres)

**Files:**
- Create: `services/auth/tests/auth.integration.test.ts`

- [ ] **Step 1: Write the integration test**

```ts
import { describe, it, expect, beforeEach, beforeAll } from 'vitest';
import request from 'supertest';
import { testPool, truncateAll } from './helpers/db.js';
import { createApp } from '../src/app.js';

const app = createApp();
let providerId: string;

const register = (body: Record<string, unknown>) =>
  request(app).post('/api/v1/auth/register').send(body);

const baseStaff = () => ({
  providerId,
  email: 'staff@demo.test',
  password: 'Passw0rd!',
  role: 'staff',
  firstName: 'Sam',
  lastName: 'Staff',
});

beforeAll(async () => {
  const { rows } = await testPool.query<{ id: string }>(
    "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo','demo-it','en') RETURNING id",
  );
  providerId = rows[0]!.id;
});

beforeEach(async () => {
  await truncateAll();
  const { rows } = await testPool.query<{ id: string }>(
    "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo','demo-it','en') RETURNING id",
  );
  providerId = rows[0]!.id;
});

describe('POST /register', () => {
  it('registers a staff user (201)', async () => {
    const res = await register(baseStaff());
    expect(res.status).toBe(201);
    expect(res.body.data.userId).toBeDefined();
  });

  it('rejects duplicate email (409)', async () => {
    await register(baseStaff());
    const res = await register(baseStaff());
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it('rejects invalid payload (400)', async () => {
    const res = await register({ ...baseStaff(), password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /login', () => {
  beforeEach(async () => {
    await register(baseStaff());
  });

  it('logs in with correct credentials (200)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'Passw0rd!' });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.refreshToken).toBeDefined();
    expect(res.body.data.user.userType).toBe('staff');
  });

  it('rejects wrong password (401)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'nope12345' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('rejects unknown email (401)', async () => {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'ghost@demo.test', password: 'Passw0rd!' });
    expect(res.status).toBe(401);
  });
});

describe('GET /me', () => {
  it('returns the user with a valid token (200) and 401 without', async () => {
    await register(baseStaff());
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'Passw0rd!' });
    const token = login.body.data.accessToken as string;

    const ok = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(ok.status).toBe(200);
    expect(ok.body.data.user.email).toBe('staff@demo.test');

    const noAuth = await request(app).get('/api/v1/auth/me');
    expect(noAuth.status).toBe(401);
  });
});

describe('POST /refresh', () => {
  it('rotates the refresh token and detects reuse', async () => {
    await register(baseStaff());
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ providerId, email: 'staff@demo.test', password: 'Passw0rd!' });
    const oldRefresh = login.body.data.refreshToken as string;

    const first = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: oldRefresh });
    expect(first.status).toBe(200);
    expect(first.body.data.refreshToken).not.toBe(oldRefresh);

    // reusing the old (now replaced) token must fail
    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: oldRefresh });
    expect(reuse.status).toBe(401);
    expect(reuse.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('POST /logout', () => {
  it('requires auth (401 without token)', async () => {
    const res = await request(app).post('/api/v1/auth/logout');
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Ensure test DB is migrated, then run**

Run:
```bash
npm -w @car-rental/auth run migrate:test
npm -w @car-rental/auth exec vitest run tests/auth.integration.test.ts
```
Expected: all tests PASS. (If `config` complains, confirm `tests/helpers/db.ts` sets `DATABASE_URL` to the test DB before app import — it is imported first here.)

- [ ] **Step 3: Commit**

Run:
```bash
git add -A && git commit -m "test(auth): endpoint integration tests — happy + negative paths"
```

---

## Task 13: Tenant-isolation test

**Files:**
- Create: `services/auth/tests/tenant-isolation.test.ts`

- [ ] **Step 1: Write the test**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { testPool, truncateAll } from './helpers/db.js';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/lib/jwt.js';

const app = createApp();

describe('tenant isolation', () => {
  let providerA: string;
  let providerB: string;
  let userBId: string;

  beforeEach(async () => {
    await truncateAll();
    const a = await testPool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('A','a','en') RETURNING id",
    );
    const b = await testPool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('B','b','en') RETURNING id",
    );
    providerA = a.rows[0]!.id;
    providerB = b.rows[0]!.id;
    const u = await testPool.query<{ id: string }>(
      `INSERT INTO staff_user (provider_id, email, password_hash, first_name, last_name, role)
       VALUES ($1,'b@b.com','x','B','User','staff') RETURNING id`,
      [providerB],
    );
    userBId = u.rows[0]!.id;
  });

  it("provider A's token cannot read provider B's user via /me", async () => {
    // forge a token claiming provider A but carrying provider B's user id
    const token = signAccessToken({ sub: userBId, providerId: providerA, userType: 'staff' });
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('USER_NOT_FOUND');
  });
});
```

- [ ] **Step 2: Run it**

Run: `npm -w @car-rental/auth exec vitest run tests/tenant-isolation.test.ts`
Expected: PASS — the scoped `findById(providerId, id)` returns nothing, yielding 404.

- [ ] **Step 3: Commit**

Run:
```bash
git add -A && git commit -m "test(auth): tenant isolation — cross-provider read fails"
```

---

## Task 14: Seed script + one-command dev + final verification

**Files:**
- Create: `services/auth/scripts/seed.ts`

- [ ] **Step 1: Create `services/auth/scripts/seed.ts`**

```ts
import { pool } from '../src/db/client.js';
import { hashPassword } from '../src/lib/password.js';

const main = async (): Promise<void> => {
  const existing = await pool.query("SELECT id FROM provider WHERE slug = 'demo'");
  let providerId = existing.rows[0]?.id as string | undefined;
  if (!providerId) {
    const p = await pool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo Rentals','demo','en') RETURNING id",
    );
    providerId = p.rows[0]!.id;
  }
  const hash = await hashPassword('Passw0rd!');
  await pool.query(
    `INSERT INTO staff_user (provider_id, email, password_hash, first_name, last_name, role)
     VALUES ($1,'owner@demo.test',$2,'Demo','Owner','owner')
     ON CONFLICT (provider_id, email) DO NOTHING`,
    [providerId, hash],
  );
  // eslint-disable-next-line no-console
  console.log(`Seeded provider ${providerId} with owner@demo.test / Passw0rd!`);
  await pool.end();
};

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error(e);
  process.exit(1);
});
```

- [ ] **Step 2: Run the full one-command dev path on a clean DB**

Run:
```bash
docker compose -f infra/docker/docker-compose.yml down -v
npm run dev
```
Expected: Docker comes up, migrations apply, seed prints the demo credentials, service logs `auth service listening on :4000`. (Ctrl-C to stop after confirming.)

- [ ] **Step 3: Smoke-test the live endpoints**

Run (in a second terminal, against the seeded demo provider — replace `<PROVIDER_ID>` from seed output):
```bash
curl -s localhost:4000/health
curl -s -X POST localhost:4000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"providerId":"<PROVIDER_ID>","email":"owner@demo.test","password":"Passw0rd!"}'
```
Expected: `/health` → `{"data":{"ok":true}}`; login → `{"data":{"accessToken":...,"refreshToken":...,"user":...}}`.

- [ ] **Step 4: Full verification suite (Definition of Done)**

Run:
```bash
npm run typecheck
npm run lint
npm test
```
Expected: typecheck clean (no `any`), lint clean (0 warnings), all unit + integration tests green.

- [ ] **Step 5: Grep for leaked secrets/PII in logs (manual DoD check)**

Run:
```bash
grep -rnE "password_hash|refreshToken|Passw0rd" services/auth/src || echo "no plaintext secret logging found"
```
Expected: no `console.log` of password hashes, raw refresh tokens, or OTP/plaintext. (Matches in schema/type code are fine; logging is what matters.)

- [ ] **Step 6: Commit**

Run:
```bash
git add -A && git commit -m "feat(auth): seed script + one-command dev; slice 1 complete"
```

---

## Definition of Done (from spec §10)

- [ ] Fresh-clone bootstrap: `git clone && npm install && npm run dev` works.
- [ ] All endpoints return documented shapes for happy + every listed negative case.
- [ ] `npm test` green across the workspace.
- [ ] `npm run lint` clean (no warnings).
- [ ] `npm run typecheck` clean (no `any`, no `@ts-ignore` without a reason).
- [ ] `tenant-isolation.test.ts` proves cross-tenant access fails.
- [ ] `.env.example` committed; real `.env` ignored.
- [ ] README documents the one-command start.
- [ ] No secrets/PII/plaintext tokens in logs (grep-checked).
- [ ] Spec + plan committed under `docs/superpowers/`.

## Scope notes / deviations from spec

- **No Docker on the build machine → local Homebrew Postgres used.** The spec/§16 assumed Postgres via Docker Compose (two containers, ports 5432 + 5433). This machine has no Docker but a running Homebrew Postgres 16 on `:5432`. We use **one instance with two databases** (`car_rental`, `car_rental_test`). `docker-compose.yml` is still committed as the canonical team/CI path. This preserves the "real DB, never mock" rule (`CLAUDE.md §12.2`) — it is real Postgres, just not containerized.
- The spec lists `/auth/password/reset-request` and `/auth/password/reset` endpoints. They are **deferred** within this slice to keep it focused on the credential + session core the web UI needs first; they land in the auth-extensions slice alongside real email delivery. If you want them in this slice, add a Task 11b/12b mirroring register/login with a `password_reset_token` table — flag before doing so, since it widens scope.
- Rate limiting on auth endpoints is deferred to the hardening slice (per spec §9).
```
