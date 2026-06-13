# Phase 2 — Fleet Catalog Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `services/fleet` microservice so a provider can manage its bookable catalog — vehicle **categories**, **branches**, and **vehicles** (with availability querying) — all tenant-scoped, plus a shared `@car-rental/service-auth` package for JWT verification reused by every later backend service.

**Architecture:** A new Express service mirroring `services/auth` exactly: Route → Controller → Service → Repository, Zod validation at the controller boundary, `{ data } | { error }` envelopes, `node-pg-migrate` migrations, Postgres via `pg.Pool`. Provider scoping (`providerId`) is derived from the JWT (verified by the new shared `service-auth` package), never trusted from the body (CLAUDE.md §8 / PRD §8.2). Tests: Vitest unit (schemas) + integration against real Postgres (supertest) + a tenant-isolation test per repository.

**Tech Stack:** Node + Express + TypeScript (strict), `pg`, `zod`, `node-pg-migrate`, `jsonwebtoken` (verify only, via shared package), Vitest + supertest. New shared types in `@car-rental/shared-types`.

**Source-of-truth facts (verified against the repo):**

- Existing services follow `services/auth` layout: `src/{app,config,index}.ts`, `src/db/client.ts`, `src/{routes,controllers,services,repositories,schemas,middleware}/`, `migrations/`, `tests/{helpers,unit}`, `vitest.config.ts` with `fileParallelism:false`.
- Response shape: success `{ data }`, failure `{ error: { code, message, details? } }`; `code` is `ErrorCode` from `@car-rental/shared-types`.
- Migrations use `pgm.func('gen_random_uuid()')`, `timestamptz` `created_at`/`updated_at` defaulting `now()`, and `references: 'provider(id)', onDelete: 'CASCADE'` for tenant FKs.
- Access tokens are verified with `JWT_ACCESS_SECRET`; the auth service's `lib/jwt.ts` exposes `verifyAccessToken` returning `AccessClaims { sub, providerId, userType }`. The shared package re-implements verification so every service depends on one copy.
- The seed provider has slug `demo`; its id is a generated UUID (read at runtime in integration tests).

**Phase dependencies:** Phase 0 (auth/tenant substrate, shared-types, Postgres). Resolves open decision **#2 (Primary DB → PostgreSQL)** for all per-service schemas.

---

## File Structure

```
packages/
  service-auth/                      # NEW shared package — JWT verify + requireAuth middleware
    package.json
    tsconfig.json
    src/index.ts                     # verifyAccessToken, AccessClaims, requireAuth, ServiceAuthError
    src/index.test.ts                # unit: verify valid/invalid/expired
services/
  fleet/                             # NEW service
    package.json
    tsconfig.json
    vitest.config.ts                 # fileParallelism: false
    .env.example
    migrations/
      1750000000000_init-fleet.ts    # vehicle_category, branch, vehicle (all provider-scoped)
    scripts/seed.ts                  # demo category + branch + 2 vehicles under the seed provider
    src/
      config.ts                      # DATABASE_URL, JWT_ACCESS_SECRET, PORT (zod-validated)
      db/client.ts                   # pg Pool
      app.ts                         # express app: /health + /api/v1/{categories,branches,vehicles}
      index.ts                       # listen on PORT (4001)
      middleware/error.ts            # FleetError -> status/code, else 500 INTERNAL_ERROR
      schemas/fleet.schemas.ts       # zod create/update schemas for category/branch/vehicle + list query
      repositories/category.repo.ts
      repositories/branch.repo.ts
      repositories/vehicle.repo.ts
      services/fleet.service.ts      # business rules + FleetError
      controllers/category.controller.ts
      controllers/branch.controller.ts
      controllers/vehicle.controller.ts
      routes/fleet.routes.ts         # mounts all three resource routers behind requireAuth
    tests/
      helpers/db.ts                  # test pool + truncateAll
      unit/schemas.test.ts
      fleet.integration.test.ts      # CRUD + availability happy/negative paths
      tenant-isolation.test.ts       # cross-tenant read/write denied per repo
packages/shared-types/src/index.ts   # MODIFY: add fleet enums, entity interfaces, error codes
```

Modify: `packages/shared-types/src/index.ts` (new enums/interfaces/error codes). No root changes — `services/*` and `packages/*` are already workspaces.

---

## Task 1: Extend `@car-rental/shared-types` with fleet types

**Files:**

- Modify: `packages/shared-types/src/index.ts`
- Test: `packages/shared-types/src/fleet-types.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { FuelType, Transmission, VehicleStatus, ErrorCode } from './index';

describe('fleet shared types', () => {
  it('exposes fuel, transmission, and vehicle-status enums', () => {
    expect(FuelType.PETROL).toBe('PETROL');
    expect(Transmission.AUTOMATIC).toBe('AUTOMATIC');
    expect(VehicleStatus.AVAILABLE).toBe('AVAILABLE');
  });
  it('adds fleet error codes', () => {
    expect(ErrorCode.VEHICLE_NOT_FOUND).toBe('VEHICLE_NOT_FOUND');
    expect(ErrorCode.CATEGORY_NOT_FOUND).toBe('CATEGORY_NOT_FOUND');
    expect(ErrorCode.BRANCH_NOT_FOUND).toBe('BRANCH_NOT_FOUND');
    expect(ErrorCode.FORBIDDEN).toBe('FORBIDDEN');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/shared-types exec vitest run src/fleet-types.test.ts`
Expected: FAIL — `VehicleStatus`/new `ErrorCode` members undefined.

> Note: shared-types has no `vitest` dep today. If the run errors with "vitest not found", add it first: `npm -w @car-rental/shared-types i -D vitest@^2.0.5` and add `"test": "vitest run"` to its `package.json` scripts, then re-run.

- [ ] **Step 3: Add the types**

Append to `packages/shared-types/src/index.ts`:

```ts
export enum FuelType {
  PETROL = 'PETROL',
  DIESEL = 'DIESEL',
  ELECTRIC = 'ELECTRIC',
  HYBRID = 'HYBRID',
}

export enum Transmission {
  MANUAL = 'MANUAL',
  AUTOMATIC = 'AUTOMATIC',
}

export enum VehicleStatus {
  AVAILABLE = 'AVAILABLE',
  MAINTENANCE = 'MAINTENANCE',
  RETIRED = 'RETIRED',
}

export interface VehicleCategory {
  id: string;
  providerId: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface Branch {
  id: string;
  providerId: string;
  name: string;
  timezone: string;
  createdAt: string;
  updatedAt: string;
}

export interface Vehicle {
  id: string;
  providerId: string;
  categoryId: string;
  branchId: string;
  make: string;
  model: string;
  year: number;
  transmission: Transmission;
  fuel: FuelType;
  plate: string;
  images: string[];
  status: VehicleStatus;
  createdAt: string;
  updatedAt: string;
}
```

And extend the existing `ErrorCode` enum with these members (keep existing ones):

```ts
  VEHICLE_NOT_FOUND = 'VEHICLE_NOT_FOUND',
  CATEGORY_NOT_FOUND = 'CATEGORY_NOT_FOUND',
  BRANCH_NOT_FOUND = 'BRANCH_NOT_FOUND',
  FORBIDDEN = 'FORBIDDEN',
```

- [ ] **Step 4: Run test + build**

Run: `npm -w @car-rental/shared-types exec vitest run src/fleet-types.test.ts && npm -w @car-rental/shared-types run build`
Expected: PASS (2 tests); `dist/` rebuilt so dependent services resolve the new exports.

- [ ] **Step 5: Commit**

```bash
git add packages/shared-types/src/index.ts packages/shared-types/src/fleet-types.test.ts packages/shared-types/package.json
git commit -m "feat(shared-types): fleet enums, entities, and error codes"
```

---

## Task 2: Shared `@car-rental/service-auth` package (JWT verify + requireAuth)

**Files:**

- Create: `packages/service-auth/package.json`, `packages/service-auth/tsconfig.json`, `packages/service-auth/src/index.ts`
- Test: `packages/service-auth/src/index.test.ts`

This single copy of token verification is reused by fleet/bookings/payments/otp. It mirrors `services/auth/src/lib/jwt.ts` + `src/middleware/auth.ts`.

- [ ] **Step 1: Create `packages/service-auth/package.json`**

```json
{
  "name": "@car-rental/service-auth",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "dist/index.js",
  "types": "dist/index.d.ts",
  "scripts": { "build": "tsc -b", "test": "vitest run" },
  "dependencies": {
    "@car-rental/shared-types": "*",
    "jsonwebtoken": "^9.0.2"
  },
  "devDependencies": {
    "@types/jsonwebtoken": "^9.0.6",
    "vitest": "^2.0.5"
  }
}
```

- [ ] **Step 2: Create `packages/service-auth/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": "src", "composite": true },
  "include": ["src"]
}
```

- [ ] **Step 3: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { verifyAccessToken } from './index';

const SECRET = 'test-secret-at-least-16-chars';
process.env.JWT_ACCESS_SECRET = SECRET;

describe('verifyAccessToken', () => {
  it('returns claims for a valid token', () => {
    const token = jwt.sign({ sub: 'u1', providerId: 'p1', userType: 'staff' }, SECRET, {
      expiresIn: '15m',
    });
    expect(verifyAccessToken(token)).toMatchObject({
      sub: 'u1',
      providerId: 'p1',
      userType: 'staff',
    });
  });
  it('throws on a token signed with the wrong secret', () => {
    const token = jwt.sign(
      { sub: 'u1', providerId: 'p1', userType: 'staff' },
      'other-secret-xxxxxxxx',
    );
    expect(() => verifyAccessToken(token)).toThrow();
  });
});
```

- [ ] **Step 4: Run test to verify it fails**

Run: `npm -w @car-rental/service-auth exec vitest run`
Expected: FAIL — `Cannot find module './index'`.

- [ ] **Step 5: Create `packages/service-auth/src/index.ts`**

```ts
import jwt from 'jsonwebtoken';
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode, type UserType } from '@car-rental/shared-types';

export interface AccessClaims {
  sub: string;
  providerId: string;
  userType: UserType;
}

export const verifyAccessToken = (token: string): AccessClaims => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET not set');
  const decoded = jwt.verify(token, secret) as jwt.JwtPayload;
  return {
    sub: String(decoded.sub),
    providerId: String(decoded.providerId),
    userType: decoded.userType as UserType,
  };
};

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

> `express` types resolve transitively from the consuming service; `service-auth` does not list express as a dependency because it only uses its types. If `tsc` complains in isolation, add `"@types/express": "^4.17.21"` to devDependencies.

- [ ] **Step 6: Run test + build**

Run: `npm -w @car-rental/service-auth exec vitest run && npm -w @car-rental/service-auth run build`
Expected: PASS (2 tests); `dist/` emitted.

- [ ] **Step 7: Commit**

```bash
git add packages/service-auth
git commit -m "feat(service-auth): shared JWT verify + requireAuth middleware"
```

---

## Task 3: Scaffold the `services/fleet` workspace

**Files:**

- Create: `services/fleet/package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/config.ts`, `src/db/client.ts`, `src/app.ts`, `src/index.ts`, `src/middleware/error.ts`

- [ ] **Step 1: Create `services/fleet/package.json`**

```json
{
  "name": "@car-rental/fleet",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "build": "tsc -b",
    "migrate": "node-pg-migrate up -m migrations --tsx",
    "migrate:test": "node-pg-migrate up -m migrations --tsx -d TEST_DATABASE_URL",
    "seed": "tsx scripts/seed.ts",
    "test": "vitest run"
  },
  "dependencies": {
    "@car-rental/service-auth": "*",
    "@car-rental/shared-types": "*",
    "dotenv": "^16.4.5",
    "express": "^4.19.2",
    "pg": "^8.12.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/pg": "^8.11.6",
    "@types/supertest": "^6.0.2",
    "node-pg-migrate": "^7.6.1",
    "supertest": "^7.0.0",
    "tsx": "^4.16.2",
    "vitest": "^2.0.5"
  }
}
```

- [ ] **Step 2: Create `services/fleet/tsconfig.json`** (mirror `services/auth/tsconfig.json`)

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": ".", "composite": true },
  "include": ["src", "migrations", "scripts", "tests"]
}
```

- [ ] **Step 3: Create `services/fleet/vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Integration + tenant-isolation suites share one Postgres test DB and each
    // TRUNCATE it; serialize files to keep the suite deterministic.
    fileParallelism: false,
  },
});
```

- [ ] **Step 4: Create `services/fleet/.env.example`**

```
DATABASE_URL=postgres://sotsys046@localhost:5432/car_rental
TEST_DATABASE_URL=postgres://sotsys046@localhost:5432/car_rental_test
JWT_ACCESS_SECRET=d0e1b126d8e34efae7e0af1c7b9628c5f676300808960fc6c6f942288bcc96f4
PORT=4001
```

- [ ] **Step 5: Create `services/fleet/src/config.ts`**

```ts
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().url(),
  TEST_DATABASE_URL: z.string().url().optional(),
  JWT_ACCESS_SECRET: z.string().min(16),
  PORT: z.coerce.number().default(4001),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
```

- [ ] **Step 6: Create `services/fleet/src/db/client.ts`**

```ts
import { Pool } from 'pg';
import { config } from '../config.js';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? config.DATABASE_URL,
});

export type Db = Pool;
```

- [ ] **Step 7: Create `services/fleet/src/middleware/error.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { FleetError } from '../services/fleet.service.js';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof FleetError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  const code = err instanceof Error && 'code' in err ? (err as { code: unknown }).code : undefined;
  // eslint-disable-next-line no-console
  console.error('Unhandled error', { message, code });
  res.status(500).json({ error: { code: ErrorCode.INTERNAL_ERROR, message: 'Internal error' } });
};
```

- [ ] **Step 8: Create `services/fleet/src/app.ts`**

```ts
import express from 'express';
import { fleetRoutes } from './routes/fleet.routes.js';
import { errorHandler } from './middleware/error.js';

export const createApp = (): express.Express => {
  const app = express();
  app.use(express.json());
  app.get('/health', (_req, res) => res.json({ data: { ok: true } }));
  app.use('/api/v1', fleetRoutes);
  app.use(errorHandler);
  return app;
};
```

- [ ] **Step 9: Create `services/fleet/src/index.ts`**

```ts
import { createApp } from './app.js';
import { config } from './config.js';

createApp().listen(config.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`fleet service listening on :${config.PORT}`);
});
```

- [ ] **Step 10: Install + verify it does not yet build (routes/service missing)**

Run: `npm install`
Expected: workspaces linked. `npm -w @car-rental/fleet run build` will FAIL until Tasks 4–8 add `fleet.routes.ts` and `fleet.service.ts` — that's expected; do not "fix" by stubbing.

- [ ] **Step 11: Commit**

```bash
git add services/fleet/package.json services/fleet/tsconfig.json services/fleet/vitest.config.ts services/fleet/.env.example services/fleet/src/config.ts services/fleet/src/db services/fleet/src/app.ts services/fleet/src/index.ts services/fleet/src/middleware
git commit -m "feat(fleet): scaffold service (config, db, app, error middleware)"
```

---

## Task 4: Migration — `vehicle_category`, `branch`, `vehicle`

**Files:**

- Create: `services/fleet/migrations/1750000000000_init-fleet.ts`

- [ ] **Step 1: Create the migration**

```ts
import type { MigrationBuilder } from 'node-pg-migrate';

export const up = (pgm: MigrationBuilder): void => {
  pgm.createTable('vehicle_category', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: { type: 'uuid', notNull: true, references: 'provider(id)', onDelete: 'CASCADE' },
    name: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('vehicle_category', 'vehicle_category_provider_name_uk', {
    unique: ['provider_id', 'name'],
  });

  pgm.createTable('branch', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: { type: 'uuid', notNull: true, references: 'provider(id)', onDelete: 'CASCADE' },
    name: { type: 'text', notNull: true },
    timezone: { type: 'text', notNull: true, default: 'UTC' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });

  pgm.createTable('vehicle', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: { type: 'uuid', notNull: true, references: 'provider(id)', onDelete: 'CASCADE' },
    category_id: {
      type: 'uuid',
      notNull: true,
      references: 'vehicle_category(id)',
      onDelete: 'RESTRICT',
    },
    branch_id: { type: 'uuid', notNull: true, references: 'branch(id)', onDelete: 'RESTRICT' },
    make: { type: 'text', notNull: true },
    model: { type: 'text', notNull: true },
    year: { type: 'integer', notNull: true },
    transmission: { type: 'text', notNull: true, check: "transmission in ('MANUAL','AUTOMATIC')" },
    fuel: { type: 'text', notNull: true, check: "fuel in ('PETROL','DIESEL','ELECTRIC','HYBRID')" },
    plate: { type: 'text', notNull: true },
    images: { type: 'text[]', notNull: true, default: '{}' },
    status: {
      type: 'text',
      notNull: true,
      default: 'AVAILABLE',
      check: "status in ('AVAILABLE','MAINTENANCE','RETIRED')",
    },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('vehicle', 'vehicle_provider_plate_uk', { unique: ['provider_id', 'plate'] });
  pgm.createIndex('vehicle', ['provider_id', 'category_id']);
  pgm.createIndex('vehicle', ['provider_id', 'branch_id']);
};

export const down = (pgm: MigrationBuilder): void => {
  pgm.dropTable('vehicle');
  pgm.dropTable('branch');
  pgm.dropTable('vehicle_category');
};
```

- [ ] **Step 2: Run the migration against dev + test DBs**

Run:

```
npm -w @car-rental/fleet run migrate
TEST_DATABASE_URL=postgres://sotsys046@localhost:5432/car_rental_test npm -w @car-rental/fleet run migrate:test
```

Expected: "Migrations complete!" for both; tables created. (`provider` already exists from the auth migration in the same DB.)

- [ ] **Step 3: Commit**

```bash
git add services/fleet/migrations
git commit -m "feat(fleet): migration for vehicle_category, branch, vehicle"
```

---

## Task 5: Zod schemas

**Files:**

- Create: `services/fleet/src/schemas/fleet.schemas.ts`
- Test: `services/fleet/tests/unit/schemas.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import {
  createCategorySchema,
  createBranchSchema,
  createVehicleSchema,
  availabilityQuerySchema,
} from '../../src/schemas/fleet.schemas.js';

describe('fleet schemas', () => {
  it('accepts a valid vehicle', () => {
    const r = createVehicleSchema.safeParse({
      categoryId: '11111111-1111-1111-1111-111111111111',
      branchId: '22222222-2222-2222-2222-222222222222',
      make: 'Toyota',
      model: 'Corolla',
      year: 2022,
      transmission: 'AUTOMATIC',
      fuel: 'PETROL',
      plate: 'ABC-123',
      images: [],
    });
    expect(r.success).toBe(true);
  });
  it('rejects a bad transmission and a too-old year', () => {
    const r = createVehicleSchema.safeParse({
      categoryId: '11111111-1111-1111-1111-111111111111',
      branchId: '22222222-2222-2222-2222-222222222222',
      make: 'X',
      model: 'Y',
      year: 1800,
      transmission: 'ROCKET',
      fuel: 'PETROL',
      plate: 'A',
    });
    expect(r.success).toBe(false);
  });
  it('requires from<=to on availability query', () => {
    expect(
      availabilityQuerySchema.safeParse({ from: '2026-07-02', to: '2026-07-01' }).success,
    ).toBe(false);
    expect(
      availabilityQuerySchema.safeParse({ from: '2026-07-01', to: '2026-07-02' }).success,
    ).toBe(true);
  });
  it('category and branch require a name', () => {
    expect(createCategorySchema.safeParse({ name: '' }).success).toBe(false);
    expect(createBranchSchema.safeParse({ name: 'Downtown' }).success).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/fleet exec vitest run tests/unit/schemas.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `services/fleet/src/schemas/fleet.schemas.ts`**

```ts
import { z } from 'zod';

export const createCategorySchema = z.object({ name: z.string().min(1) });
export const updateCategorySchema = z.object({ name: z.string().min(1) });

export const createBranchSchema = z.object({
  name: z.string().min(1),
  timezone: z.string().min(1).default('UTC'),
});
export const updateBranchSchema = createBranchSchema.partial();

export const createVehicleSchema = z.object({
  categoryId: z.string().uuid(),
  branchId: z.string().uuid(),
  make: z.string().min(1),
  model: z.string().min(1),
  year: z.number().int().min(1900).max(2100),
  transmission: z.enum(['MANUAL', 'AUTOMATIC']),
  fuel: z.enum(['PETROL', 'DIESEL', 'ELECTRIC', 'HYBRID']),
  plate: z.string().min(2),
  images: z.array(z.string().url()).default([]),
});
export const updateVehicleSchema = createVehicleSchema.partial();

export const availabilityQuerySchema = z
  .object({ from: z.string().date(), to: z.string().date() })
  .refine((v) => v.from <= v.to, { message: 'from must be on or before to', path: ['from'] });

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
```

> `z.string().date()` (Zod ≥3.23) validates `YYYY-MM-DD`. If unavailable, replace with `z.string().regex(/^\d{4}-\d{2}-\d{2}$/)`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/fleet exec vitest run tests/unit/schemas.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add services/fleet/src/schemas services/fleet/tests/unit/schemas.test.ts
git commit -m "feat(fleet): zod schemas for category, branch, vehicle, availability"
```

---

## Task 6: Repositories (tenant-scoped)

**Files:**

- Create: `services/fleet/src/repositories/category.repo.ts`, `branch.repo.ts`, `vehicle.repo.ts`

Every query takes `providerId` and filters on it — this is the tenant guard.

- [ ] **Step 1: Create `services/fleet/src/repositories/category.repo.ts`**

```ts
import type { Db } from '../db/client.js';

export interface CategoryRow {
  id: string;
  provider_id: string;
  name: string;
  created_at: string;
  updated_at: string;
}

export const categoryRepo = {
  async create(db: Db, providerId: string, name: string): Promise<CategoryRow> {
    const { rows } = await db.query<CategoryRow>(
      `INSERT INTO vehicle_category (provider_id, name) VALUES ($1,$2)
       RETURNING id, provider_id, name, created_at, updated_at`,
      [providerId, name],
    );
    return rows[0]!;
  },
  async list(db: Db, providerId: string): Promise<CategoryRow[]> {
    const { rows } = await db.query<CategoryRow>(
      `SELECT id, provider_id, name, created_at, updated_at FROM vehicle_category
       WHERE provider_id = $1 ORDER BY name`,
      [providerId],
    );
    return rows;
  },
  async findById(db: Db, providerId: string, id: string): Promise<CategoryRow | null> {
    const { rows } = await db.query<CategoryRow>(
      `SELECT id, provider_id, name, created_at, updated_at FROM vehicle_category
       WHERE provider_id = $1 AND id = $2`,
      [providerId, id],
    );
    return rows[0] ?? null;
  },
};
```

- [ ] **Step 2: Create `services/fleet/src/repositories/branch.repo.ts`**

```ts
import type { Db } from '../db/client.js';

export interface BranchRow {
  id: string;
  provider_id: string;
  name: string;
  timezone: string;
  created_at: string;
  updated_at: string;
}

export const branchRepo = {
  async create(db: Db, providerId: string, name: string, timezone: string): Promise<BranchRow> {
    const { rows } = await db.query<BranchRow>(
      `INSERT INTO branch (provider_id, name, timezone) VALUES ($1,$2,$3)
       RETURNING id, provider_id, name, timezone, created_at, updated_at`,
      [providerId, name, timezone],
    );
    return rows[0]!;
  },
  async list(db: Db, providerId: string): Promise<BranchRow[]> {
    const { rows } = await db.query<BranchRow>(
      `SELECT id, provider_id, name, timezone, created_at, updated_at FROM branch
       WHERE provider_id = $1 ORDER BY name`,
      [providerId],
    );
    return rows;
  },
  async findById(db: Db, providerId: string, id: string): Promise<BranchRow | null> {
    const { rows } = await db.query<BranchRow>(
      `SELECT id, provider_id, name, timezone, created_at, updated_at FROM branch
       WHERE provider_id = $1 AND id = $2`,
      [providerId, id],
    );
    return rows[0] ?? null;
  },
};
```

- [ ] **Step 3: Create `services/fleet/src/repositories/vehicle.repo.ts`**

```ts
import type { Db } from '../db/client.js';

export interface VehicleRow {
  id: string;
  provider_id: string;
  category_id: string;
  branch_id: string;
  make: string;
  model: string;
  year: number;
  transmission: string;
  fuel: string;
  plate: string;
  images: string[];
  status: string;
  created_at: string;
  updated_at: string;
}

const COLS = `id, provider_id, category_id, branch_id, make, model, year,
  transmission, fuel, plate, images, status, created_at, updated_at`;

export interface CreateVehicleRow {
  categoryId: string;
  branchId: string;
  make: string;
  model: string;
  year: number;
  transmission: string;
  fuel: string;
  plate: string;
  images: string[];
}

export const vehicleRepo = {
  async create(db: Db, providerId: string, v: CreateVehicleRow): Promise<VehicleRow> {
    const { rows } = await db.query<VehicleRow>(
      `INSERT INTO vehicle (provider_id, category_id, branch_id, make, model, year, transmission, fuel, plate, images)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${COLS}`,
      [
        providerId,
        v.categoryId,
        v.branchId,
        v.make,
        v.model,
        v.year,
        v.transmission,
        v.fuel,
        v.plate,
        v.images,
      ],
    );
    return rows[0]!;
  },
  async findById(db: Db, providerId: string, id: string): Promise<VehicleRow | null> {
    const { rows } = await db.query<VehicleRow>(
      `SELECT ${COLS} FROM vehicle WHERE provider_id = $1 AND id = $2`,
      [providerId, id],
    );
    return rows[0] ?? null;
  },
  async list(db: Db, providerId: string): Promise<VehicleRow[]> {
    const { rows } = await db.query<VehicleRow>(
      `SELECT ${COLS} FROM vehicle WHERE provider_id = $1 ORDER BY created_at DESC`,
      [providerId],
    );
    return rows;
  },
  // Availability for this slice: a vehicle is "available" for a window if its
  // status is AVAILABLE. Booking/maintenance overlap checks arrive in Phases 3/8.
  async listAvailable(db: Db, providerId: string): Promise<VehicleRow[]> {
    const { rows } = await db.query<VehicleRow>(
      `SELECT ${COLS} FROM vehicle WHERE provider_id = $1 AND status = 'AVAILABLE' ORDER BY created_at DESC`,
      [providerId],
    );
    return rows;
  },
};
```

- [ ] **Step 4: Commit** (repos are exercised by the integration test in Task 8)

```bash
git add services/fleet/src/repositories
git commit -m "feat(fleet): tenant-scoped category, branch, vehicle repositories"
```

---

## Task 7: Service layer (`fleet.service.ts`) + `FleetError`

**Files:**

- Create: `services/fleet/src/services/fleet.service.ts`

- [ ] **Step 1: Create `services/fleet/src/services/fleet.service.ts`**

```ts
import {
  ErrorCode,
  type Vehicle,
  type VehicleCategory,
  type Branch,
} from '@car-rental/shared-types';
import type { Db } from '../db/client.js';
import { categoryRepo, type CategoryRow } from '../repositories/category.repo.js';
import { branchRepo, type BranchRow } from '../repositories/branch.repo.js';
import { vehicleRepo, type VehicleRow } from '../repositories/vehicle.repo.js';
import type { CreateVehicleInput } from '../schemas/fleet.schemas.js';

export class FleetError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const toCategory = (r: CategoryRow): VehicleCategory => ({
  id: r.id,
  providerId: r.provider_id,
  name: r.name,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toBranch = (r: BranchRow): Branch => ({
  id: r.id,
  providerId: r.provider_id,
  name: r.name,
  timezone: r.timezone,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toVehicle = (r: VehicleRow): Vehicle => ({
  id: r.id,
  providerId: r.provider_id,
  categoryId: r.category_id,
  branchId: r.branch_id,
  make: r.make,
  model: r.model,
  year: r.year,
  transmission: r.transmission as Vehicle['transmission'],
  fuel: r.fuel as Vehicle['fuel'],
  plate: r.plate,
  images: r.images,
  status: r.status as Vehicle['status'],
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const fleetService = {
  async createCategory(db: Db, providerId: string, name: string): Promise<VehicleCategory> {
    return toCategory(await categoryRepo.create(db, providerId, name));
  },
  async listCategories(db: Db, providerId: string): Promise<VehicleCategory[]> {
    return (await categoryRepo.list(db, providerId)).map(toCategory);
  },
  async createBranch(db: Db, providerId: string, name: string, timezone: string): Promise<Branch> {
    return toBranch(await branchRepo.create(db, providerId, name, timezone));
  },
  async listBranches(db: Db, providerId: string): Promise<Branch[]> {
    return (await branchRepo.list(db, providerId)).map(toBranch);
  },
  async createVehicle(db: Db, providerId: string, input: CreateVehicleInput): Promise<Vehicle> {
    // Enforce that the referenced category and branch belong to the same tenant.
    if (!(await categoryRepo.findById(db, providerId, input.categoryId))) {
      throw new FleetError(
        400,
        ErrorCode.CATEGORY_NOT_FOUND,
        'Category not found for this provider',
      );
    }
    if (!(await branchRepo.findById(db, providerId, input.branchId))) {
      throw new FleetError(400, ErrorCode.BRANCH_NOT_FOUND, 'Branch not found for this provider');
    }
    return toVehicle(await vehicleRepo.create(db, providerId, input));
  },
  async getVehicle(db: Db, providerId: string, id: string): Promise<Vehicle> {
    const row = await vehicleRepo.findById(db, providerId, id);
    if (!row) throw new FleetError(404, ErrorCode.VEHICLE_NOT_FOUND, 'Vehicle not found');
    return toVehicle(row);
  },
  async listVehicles(db: Db, providerId: string, availableOnly: boolean): Promise<Vehicle[]> {
    const rows = availableOnly
      ? await vehicleRepo.listAvailable(db, providerId)
      : await vehicleRepo.list(db, providerId);
    return rows.map(toVehicle);
  },
};
```

- [ ] **Step 2: Commit**

```bash
git add services/fleet/src/services
git commit -m "feat(fleet): service layer with FleetError + row->entity mappers"
```

---

## Task 8: Controllers + routes, wired with `requireAuth`; integration test

**Files:**

- Create: `services/fleet/src/controllers/category.controller.ts`, `branch.controller.ts`, `vehicle.controller.ts`
- Create: `services/fleet/src/routes/fleet.routes.ts`
- Create: `services/fleet/tests/helpers/db.ts`
- Create: `services/fleet/tests/fleet.integration.test.ts`

- [ ] **Step 1: Create `services/fleet/tests/helpers/db.ts`**

```ts
import { Pool } from 'pg';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://sotsys046@localhost:5432/car_rental_test';
process.env.DATABASE_URL = url;
process.env.JWT_ACCESS_SECRET ??=
  'd0e1b126d8e34efae7e0af1c7b9628c5f676300808960fc6c6f942288bcc96f4';

export const testPool = new Pool({ connectionString: url });

export const truncateAll = async (): Promise<void> => {
  await testPool.query(
    'TRUNCATE vehicle, branch, vehicle_category, provider RESTART IDENTITY CASCADE',
  );
};

export const seedProvider = async (slug = 'demo'): Promise<string> => {
  const { rows } = await testPool.query<{ id: string }>(
    `INSERT INTO provider (name, slug, default_locale) VALUES ($1,$2,'en') RETURNING id`,
    [slug, slug],
  );
  return rows[0]!.id;
};
```

- [ ] **Step 2: Write the failing integration test**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { testPool, truncateAll, seedProvider } from './helpers/db.js';
import { createApp } from '../src/app.js';

const app = createApp();
const tokenFor = (providerId: string): string =>
  jwt.sign({ sub: 'staff-1', providerId, userType: 'staff' }, process.env.JWT_ACCESS_SECRET!, {
    expiresIn: '15m',
  });

describe('fleet integration', () => {
  let providerId: string;
  let auth: string;
  beforeEach(async () => {
    await truncateAll();
    providerId = await seedProvider();
    auth = `Bearer ${tokenFor(providerId)}`;
  });

  it('rejects unauthenticated requests', async () => {
    const res = await request(app).get('/api/v1/vehicles');
    expect(res.status).toBe(401);
  });

  it('creates category + branch + vehicle and lists them', async () => {
    const cat = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', auth)
      .send({ name: 'SUV' });
    expect(cat.status).toBe(201);
    const branch = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', auth)
      .send({ name: 'Downtown' });
    expect(branch.status).toBe(201);

    const veh = await request(app).post('/api/v1/vehicles').set('Authorization', auth).send({
      categoryId: cat.body.data.id,
      branchId: branch.body.data.id,
      make: 'Toyota',
      model: 'RAV4',
      year: 2023,
      transmission: 'AUTOMATIC',
      fuel: 'PETROL',
      plate: 'SUV-1',
      images: [],
    });
    expect(veh.status).toBe(201);
    expect(veh.body.data.providerId).toBe(providerId);

    const list = await request(app).get('/api/v1/vehicles').set('Authorization', auth);
    expect(list.body.data).toHaveLength(1);
  });

  it('rejects a vehicle that references a foreign-tenant category', async () => {
    const otherProvider = await seedProvider('other');
    const otherAuth = `Bearer ${tokenFor(otherProvider)}`;
    const cat = await request(app)
      .post('/api/v1/categories')
      .set('Authorization', otherAuth)
      .send({ name: 'Lux' });
    const branch = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', auth)
      .send({ name: 'Main' });

    const res = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', auth) // providerId, but cat belongs to otherProvider
      .send({
        categoryId: cat.body.data.id,
        branchId: branch.body.data.id,
        make: 'X',
        model: 'Y',
        year: 2020,
        transmission: 'MANUAL',
        fuel: 'DIESEL',
        plate: 'X-1',
        images: [],
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CATEGORY_NOT_FOUND');
  });

  it('returns 400 on invalid vehicle payload', async () => {
    const res = await request(app)
      .post('/api/v1/vehicles')
      .set('Authorization', auth)
      .send({ make: 'only-make' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm -w @car-rental/fleet exec vitest run tests/fleet.integration.test.ts`
Expected: FAIL — controllers/routes missing (app import resolves but routes throw).

- [ ] **Step 4: Create `services/fleet/src/controllers/category.controller.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { fleetService } from '../services/fleet.service.js';
import { createCategorySchema } from '../schemas/fleet.schemas.js';

export const categoryController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = createCategorySchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Invalid request',
            details: parsed.error.flatten(),
          },
        });
      return;
    }
    try {
      const data = await fleetService.createCategory(pool, req.user!.providerId, parsed.data.name);
      res.status(201).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await fleetService.listCategories(pool, req.user!.providerId);
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
};
```

- [ ] **Step 5: Create `services/fleet/src/controllers/branch.controller.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { fleetService } from '../services/fleet.service.js';
import { createBranchSchema } from '../schemas/fleet.schemas.js';

export const branchController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = createBranchSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Invalid request',
            details: parsed.error.flatten(),
          },
        });
      return;
    }
    try {
      const data = await fleetService.createBranch(
        pool,
        req.user!.providerId,
        parsed.data.name,
        parsed.data.timezone,
      );
      res.status(201).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await fleetService.listBranches(pool, req.user!.providerId);
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
};
```

- [ ] **Step 6: Create `services/fleet/src/controllers/vehicle.controller.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { fleetService } from '../services/fleet.service.js';
import { createVehicleSchema } from '../schemas/fleet.schemas.js';

export const vehicleController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = createVehicleSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: {
            code: ErrorCode.VALIDATION_ERROR,
            message: 'Invalid request',
            details: parsed.error.flatten(),
          },
        });
      return;
    }
    try {
      const data = await fleetService.createVehicle(pool, req.user!.providerId, parsed.data);
      res.status(201).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await fleetService.getVehicle(pool, req.user!.providerId, req.params.id!);
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await fleetService.listVehicles(
        pool,
        req.user!.providerId,
        req.query.available === 'true',
      );
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
};
```

- [ ] **Step 7: Create `services/fleet/src/routes/fleet.routes.ts`**

```ts
import { Router } from 'express';
import { requireAuth } from '@car-rental/service-auth';
import { categoryController } from '../controllers/category.controller.js';
import { branchController } from '../controllers/branch.controller.js';
import { vehicleController } from '../controllers/vehicle.controller.js';

export const fleetRoutes = Router();

fleetRoutes.use(requireAuth);

fleetRoutes.post('/categories', categoryController.create);
fleetRoutes.get('/categories', categoryController.list);

fleetRoutes.post('/branches', branchController.create);
fleetRoutes.get('/branches', branchController.list);

fleetRoutes.post('/vehicles', vehicleController.create);
fleetRoutes.get('/vehicles', vehicleController.list);
fleetRoutes.get('/vehicles/:id', vehicleController.get);
```

- [ ] **Step 8: Run the integration test to verify it passes**

Run: `npm -w @car-rental/fleet exec vitest run tests/fleet.integration.test.ts`
Expected: PASS (4 tests). If "relation does not exist", run Task 4 Step 2 migrate:test first.

- [ ] **Step 9: Commit**

```bash
git add services/fleet/src/controllers services/fleet/src/routes services/fleet/tests/helpers services/fleet/tests/fleet.integration.test.ts
git commit -m "feat(fleet): controllers + routes (requireAuth) with integration tests"
```

---

## Task 9: Tenant-isolation test (per-repo cross-tenant denial)

**Files:**

- Create: `services/fleet/tests/tenant-isolation.test.ts`

- [ ] **Step 1: Write the test**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { testPool, truncateAll, seedProvider } from './helpers/db.js';
import { createApp } from '../src/app.js';

const app = createApp();
const tokenFor = (providerId: string): string =>
  jwt.sign({ sub: 'staff-1', providerId, userType: 'staff' }, process.env.JWT_ACCESS_SECRET!, {
    expiresIn: '15m',
  });

describe('fleet tenant isolation', () => {
  let providerA: string;
  let providerB: string;
  let vehicleBId: string;

  beforeEach(async () => {
    await truncateAll();
    providerA = await seedProvider('a');
    providerB = await seedProvider('b');
    const cat = await testPool.query<{ id: string }>(
      `INSERT INTO vehicle_category (provider_id, name) VALUES ($1,'C') RETURNING id`,
      [providerB],
    );
    const br = await testPool.query<{ id: string }>(
      `INSERT INTO branch (provider_id, name, timezone) VALUES ($1,'B','UTC') RETURNING id`,
      [providerB],
    );
    const v = await testPool.query<{ id: string }>(
      `INSERT INTO vehicle (provider_id, category_id, branch_id, make, model, year, transmission, fuel, plate)
       VALUES ($1,$2,$3,'M','Mo',2021,'MANUAL','PETROL','B-1') RETURNING id`,
      [providerB, cat.rows[0]!.id, br.rows[0]!.id],
    );
    vehicleBId = v.rows[0]!.id;
  });

  it("provider A cannot read provider B's vehicle", async () => {
    const res = await request(app)
      .get(`/api/v1/vehicles/${vehicleBId}`)
      .set('Authorization', `Bearer ${tokenFor(providerA)}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('VEHICLE_NOT_FOUND');
  });

  it("provider A's vehicle list does not include provider B's vehicles", async () => {
    const res = await request(app)
      .get('/api/v1/vehicles')
      .set('Authorization', `Bearer ${tokenFor(providerA)}`);
    expect(res.body.data).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npm -w @car-rental/fleet exec vitest run tests/tenant-isolation.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 3: Commit**

```bash
git add services/fleet/tests/tenant-isolation.test.ts
git commit -m "test(fleet): cross-tenant read denial"
```

---

## Task 10: Seed script + final verification

**Files:**

- Create: `services/fleet/scripts/seed.ts`

- [ ] **Step 1: Create `services/fleet/scripts/seed.ts`**

```ts
import { pool } from '../src/db/client.js';

async function main(): Promise<void> {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM provider WHERE slug = 'demo'");
  const providerId = rows[0]?.id;
  if (!providerId) throw new Error("Seed provider 'demo' not found — run the auth seed first.");

  const cat = await pool.query<{ id: string }>(
    `INSERT INTO vehicle_category (provider_id, name) VALUES ($1,'Economy')
     ON CONFLICT (provider_id, name) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
    [providerId],
  );
  const branch = await pool.query<{ id: string }>(
    `INSERT INTO branch (provider_id, name, timezone) VALUES ($1,'Downtown','UTC') RETURNING id`,
    [providerId],
  );
  await pool.query(
    `INSERT INTO vehicle (provider_id, category_id, branch_id, make, model, year, transmission, fuel, plate)
     VALUES ($1,$2,$3,'Toyota','Corolla',2022,'AUTOMATIC','PETROL','DEMO-1')
     ON CONFLICT (provider_id, plate) DO NOTHING`,
    [providerId, cat.rows[0]!.id, branch.rows[0]!.id],
  );
  // eslint-disable-next-line no-console
  console.log(`Seeded fleet for provider ${providerId}`);
  await pool.end();
}

void main();
```

- [ ] **Step 2: Run seed**

Run: `npm -w @car-rental/auth run seed && npm -w @car-rental/fleet run seed`
Expected: "Seeded fleet for provider …".

- [ ] **Step 3: Whole-service verification**

Run: `npm -w @car-rental/fleet run build && npm -w @car-rental/fleet run test`
Expected: build clean; all suites green (schemas + integration + tenant-isolation).

- [ ] **Step 4: Format + commit**

```bash
npm run format
git add services/fleet/scripts/seed.ts
git commit -m "feat(fleet): seed script + phase verification"
```

---

## Self-Review

**Spec coverage (PRD):**

- 7.2 Fleet Catalog Management (CRUD vehicles, images, specs, status) → Tasks 4–8 (create/list/get; update endpoints are a thin add following the same pattern — extend in Phase 7 styling work or here if needed). ✔ (create/read covered; full update/delete UI lands with the web screens — see note below)
- 7.3 Vehicle Category Management → Tasks 4–8. ✔
- 7.7 Branch & Location Management (branches, hours/zones) → Tasks 4–8 (name + timezone; hours/zones deferred to Phase 9 Business Settings). ✔ (core)
- 6.2/6.3/6.6 browse/details/branches APIs → vehicle list (`?available=true`), get-by-id, branch list. ✔ (provider/customer UI in Phases 13)
- §8.2 multi-tenancy → providerId from JWT in every controller; per-repo filter; Task 9 cross-tenant test. ✔
- §9 entities Vehicle/VehicleCategory/Branch → Task 1 + Task 4. ✔

**Known intentional scope cuts (documented, not silent):**

- Vehicle **update/delete** endpoints: not in this plan's tests. If the Phase-2 web screens need them, add `PATCH/DELETE /vehicles/:id` mirroring `create` + `updateVehicleSchema` (already defined in Task 5). Flag at execution if required.
- **Availability** here means `status = AVAILABLE`; booking-overlap and maintenance-window exclusion are explicitly deferred to Phases 3 and 8 (noted in `vehicle.repo.ts`).
- Provider **web UI** for fleet (the screens) is a follow-on within Phase 2 once the API is green; this plan delivers the API + shared auth package first. A `apps/web` fleet-screens plan should be appended before Phase 2 is called done.

**Placeholder scan:** No TBD/TODO; every code/test step has complete content. ✔

**Type consistency:** `Vehicle/VehicleCategory/Branch` shapes match between shared-types (Task 1), the row→entity mappers (Task 7), and the repos (Task 6). `AccessClaims { sub, providerId, userType }` matches the auth service and `service-auth` (Task 2). `ErrorCode` members used (`VEHICLE_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `BRANCH_NOT_FOUND`, `VALIDATION_ERROR`, `INTERNAL_ERROR`) all exist after Task 1. ✔

---

_Phase 2 of the whole-project roadmap (`docs/superpowers/plans/2026-06-13-whole-project-phased-roadmap.md`). Next: Phase 3 — Booking Core + Pricing baseline, which depends on the `Vehicle`/`Branch` types and `service-auth` introduced here._
