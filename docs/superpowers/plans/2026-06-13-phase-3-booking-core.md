# Phase 3 — Booking Core + Pricing Baseline Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up `services/bookings` so a booking can be created against a Phase-2 vehicle for a date window and rental plan, priced from a `PricingRule`, and moved through its lifecycle (`PENDING → CONFIRMED → IN_PROGRESS → COMPLETED | CANCELLED`) — with availability (no double-booking) and window validation enforced.

**Architecture:** Same Route → Controller → Service → Repository pattern as `services/auth` and `services/fleet`. Reuses `@car-rental/service-auth` for JWT/`requireAuth`. A pure `pricing.ts` module (no I/O) computes totals in integer minor units. Availability is enforced in the service by checking for overlapping non-terminal bookings on the same vehicle. Payment is **not** here — a booking is created `PENDING`; Phase 4 transitions it to `CONFIRMED` on payment. The `confirm` transition exists now (used by tests/seed and later by payments).

**Tech Stack:** Node + Express + TS (strict), `pg`, `zod`, `node-pg-migrate`, Vitest + supertest. New types in `@car-rental/shared-types` (`Booking`, `PricingRule`). Reuses `BookingStatus` and `RentalPlan` enums already in shared-types.

**Source-of-truth facts:**

- `BookingStatus` (`PENDING/CONFIRMED/IN_PROGRESS/COMPLETED/CANCELLED`) and `RentalPlan` (`DAILY/WEEKLY/MONTHLY/LONG_TERM`) already exist in `@car-rental/shared-types`. `Money { amount, currency }` exists.
- `Vehicle`, `Branch` types + `service-auth` come from Phase 2.
- Service port convention: auth 4000, fleet 4001 → **bookings 4002**.
- Money is integer minor units + ISO-4217 (PRD §9). Idempotency-Key on create (CLAUDE.md §7.2).

**Phase dependencies:** Phase 2 (vehicles, branches, availability concept; `service-auth`). Open decision **#6 (Tax/VAT)** is stubbed here (`taxMinor = 0`) and finalized in Phase 4.

---

## File Structure

```
services/bookings/
  package.json            # @car-rental/bookings (mirror fleet)
  tsconfig.json
  vitest.config.ts
  .env.example
  migrations/1750100000000_init-bookings.ts   # pricing_rule, booking
  scripts/seed.ts
  src/
    config.ts             # DATABASE_URL, JWT_ACCESS_SECRET, PORT=4002
    db/client.ts
    app.ts                # /health + /api/v1/{pricing-rules,bookings}
    index.ts
    middleware/error.ts   # BookingError -> status/code
    lib/pricing.ts        # pure: quote(plan, from, to, baseRates, extras) -> Money breakdown
    schemas/booking.schemas.ts
    repositories/pricingRule.repo.ts
    repositories/booking.repo.ts          # incl. overlapping-booking check
    services/booking.service.ts           # BookingError, lifecycle, pricing, availability
    controllers/pricingRule.controller.ts
    controllers/booking.controller.ts
    routes/bookings.routes.ts
  tests/
    helpers/db.ts
    unit/pricing.test.ts
    unit/schemas.test.ts
    bookings.integration.test.ts
    tenant-isolation.test.ts
packages/shared-types/src/index.ts        # MODIFY: Booking, PricingRule, booking error codes
```

---

## Task 1: Extend shared-types with `Booking` + `PricingRule`

**Files:**

- Modify: `packages/shared-types/src/index.ts`
- Test: `packages/shared-types/src/booking-types.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { ErrorCode, BookingStatus, RentalPlan } from './index';

describe('booking shared types', () => {
  it('reuses existing booking + plan enums', () => {
    expect(BookingStatus.CONFIRMED).toBe('CONFIRMED');
    expect(RentalPlan.WEEKLY).toBe('WEEKLY');
  });
  it('adds booking error codes', () => {
    expect(ErrorCode.BOOKING_NOT_FOUND).toBe('BOOKING_NOT_FOUND');
    expect(ErrorCode.VEHICLE_UNAVAILABLE).toBe('VEHICLE_UNAVAILABLE');
    expect(ErrorCode.INVALID_BOOKING_WINDOW).toBe('INVALID_BOOKING_WINDOW');
    expect(ErrorCode.INVALID_TRANSITION).toBe('INVALID_TRANSITION');
    expect(ErrorCode.PRICING_RULE_NOT_FOUND).toBe('PRICING_RULE_NOT_FOUND');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/shared-types exec vitest run src/booking-types.test.ts`
Expected: FAIL — new `ErrorCode` members undefined.

- [ ] **Step 3: Add the types**

Extend the `ErrorCode` enum (keep existing members):

```ts
  BOOKING_NOT_FOUND = 'BOOKING_NOT_FOUND',
  VEHICLE_UNAVAILABLE = 'VEHICLE_UNAVAILABLE',
  INVALID_BOOKING_WINDOW = 'INVALID_BOOKING_WINDOW',
  INVALID_TRANSITION = 'INVALID_TRANSITION',
  PRICING_RULE_NOT_FOUND = 'PRICING_RULE_NOT_FOUND',
```

Append interfaces:

```ts
export interface PricingRule {
  id: string;
  providerId: string;
  vehicleId: string;
  plan: RentalPlan;
  rate: Money; // per-period rate in minor units
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  providerId: string;
  customerId: string;
  vehicleId: string;
  pickupBranchId: string;
  dropoffBranchId: string;
  plan: RentalPlan;
  startDate: string; // ISO date YYYY-MM-DD
  endDate: string; // ISO date YYYY-MM-DD
  status: BookingStatus;
  subtotal: Money;
  tax: Money;
  total: Money;
  createdAt: string;
  updatedAt: string;
}
```

(`RentalPlan`, `BookingStatus`, `Money` are already imported within this file since they are defined above in the same module.)

- [ ] **Step 4: Run test + build**

Run: `npm -w @car-rental/shared-types exec vitest run src/booking-types.test.ts && npm -w @car-rental/shared-types run build`
Expected: PASS (2 tests); `dist/` rebuilt.

- [ ] **Step 5: Commit**

```bash
git add packages/shared-types/src/index.ts packages/shared-types/src/booking-types.test.ts
git commit -m "feat(shared-types): Booking, PricingRule, booking error codes"
```

---

## Task 2: Scaffold `services/bookings` (mirror fleet scaffold)

**Files:**

- Create: `services/bookings/package.json`, `tsconfig.json`, `vitest.config.ts`, `.env.example`, `src/config.ts`, `src/db/client.ts`, `src/app.ts`, `src/index.ts`, `src/middleware/error.ts`

- [ ] **Step 1: Create `services/bookings/package.json`**

```json
{
  "name": "@car-rental/bookings",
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

- [ ] **Step 2: Create `services/bookings/tsconfig.json`**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "outDir": "dist", "rootDir": ".", "composite": true },
  "include": ["src", "migrations", "scripts", "tests"]
}
```

- [ ] **Step 3: Create `services/bookings/vitest.config.ts`**

```ts
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { fileParallelism: false },
});
```

- [ ] **Step 4: Create `services/bookings/.env.example`**

```
DATABASE_URL=postgres://sotsys046@localhost:5432/car_rental
TEST_DATABASE_URL=postgres://sotsys046@localhost:5432/car_rental_test
JWT_ACCESS_SECRET=d0e1b126d8e34efae7e0af1c7b9628c5f676300808960fc6c6f942288bcc96f4
PORT=4002
```

- [ ] **Step 5: Create `services/bookings/src/config.ts`** (same shape as fleet, `PORT` default 4002)

```ts
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().url(),
  TEST_DATABASE_URL: z.string().url().optional(),
  JWT_ACCESS_SECRET: z.string().min(16),
  PORT: z.coerce.number().default(4002),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const config = parsed.data;
```

- [ ] **Step 6: Create `services/bookings/src/db/client.ts`**

```ts
import { Pool } from 'pg';
import { config } from '../config.js';

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL ?? config.DATABASE_URL,
});

export type Db = Pool;
```

- [ ] **Step 7: Create `services/bookings/src/middleware/error.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { BookingError } from '../services/booking.service.js';

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof BookingError) {
    res.status(err.status).json({ error: { code: err.code, message: err.message } });
    return;
  }
  const message = err instanceof Error ? err.message : String(err);
  // eslint-disable-next-line no-console
  console.error('Unhandled error', { message });
  res.status(500).json({ error: { code: ErrorCode.INTERNAL_ERROR, message: 'Internal error' } });
};
```

- [ ] **Step 8: Create `services/bookings/src/app.ts`**

```ts
import express from 'express';
import { bookingsRoutes } from './routes/bookings.routes.js';
import { errorHandler } from './middleware/error.js';

export const createApp = (): express.Express => {
  const app = express();
  app.use(express.json());
  app.get('/health', (_req, res) => res.json({ data: { ok: true } }));
  app.use('/api/v1', bookingsRoutes);
  app.use(errorHandler);
  return app;
};
```

- [ ] **Step 9: Create `services/bookings/src/index.ts`**

```ts
import { createApp } from './app.js';
import { config } from './config.js';

createApp().listen(config.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`bookings service listening on :${config.PORT}`);
});
```

- [ ] **Step 10: Install + commit**

Run: `npm install`
Expected: workspace linked (build fails until later tasks — expected).

```bash
git add services/bookings/package.json services/bookings/tsconfig.json services/bookings/vitest.config.ts services/bookings/.env.example services/bookings/src/config.ts services/bookings/src/db services/bookings/src/app.ts services/bookings/src/index.ts services/bookings/src/middleware
git commit -m "feat(bookings): scaffold service"
```

---

## Task 3: Migration — `pricing_rule`, `booking`

**Files:**

- Create: `services/bookings/migrations/1750100000000_init-bookings.ts`

- [ ] **Step 1: Create the migration**

```ts
import type { MigrationBuilder } from 'node-pg-migrate';

export const up = (pgm: MigrationBuilder): void => {
  pgm.createTable('pricing_rule', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: { type: 'uuid', notNull: true, references: 'provider(id)', onDelete: 'CASCADE' },
    vehicle_id: { type: 'uuid', notNull: true, references: 'vehicle(id)', onDelete: 'CASCADE' },
    plan: {
      type: 'text',
      notNull: true,
      check: "plan in ('DAILY','WEEKLY','MONTHLY','LONG_TERM')",
    },
    rate_minor: { type: 'bigint', notNull: true },
    currency: { type: 'text', notNull: true },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('pricing_rule', 'pricing_rule_vehicle_plan_uk', {
    unique: ['vehicle_id', 'plan'],
  });

  pgm.createTable('booking', {
    id: { type: 'uuid', primaryKey: true, default: pgm.func('gen_random_uuid()') },
    provider_id: { type: 'uuid', notNull: true, references: 'provider(id)', onDelete: 'CASCADE' },
    customer_id: { type: 'uuid', notNull: true, references: 'customer(id)', onDelete: 'RESTRICT' },
    vehicle_id: { type: 'uuid', notNull: true, references: 'vehicle(id)', onDelete: 'RESTRICT' },
    pickup_branch_id: {
      type: 'uuid',
      notNull: true,
      references: 'branch(id)',
      onDelete: 'RESTRICT',
    },
    dropoff_branch_id: {
      type: 'uuid',
      notNull: true,
      references: 'branch(id)',
      onDelete: 'RESTRICT',
    },
    plan: {
      type: 'text',
      notNull: true,
      check: "plan in ('DAILY','WEEKLY','MONTHLY','LONG_TERM')",
    },
    start_date: { type: 'date', notNull: true },
    end_date: { type: 'date', notNull: true },
    status: {
      type: 'text',
      notNull: true,
      default: 'PENDING',
      check: "status in ('PENDING','CONFIRMED','IN_PROGRESS','COMPLETED','CANCELLED')",
    },
    subtotal_minor: { type: 'bigint', notNull: true },
    tax_minor: { type: 'bigint', notNull: true, default: 0 },
    total_minor: { type: 'bigint', notNull: true },
    currency: { type: 'text', notNull: true },
    idempotency_key: { type: 'text' },
    created_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
    updated_at: { type: 'timestamptz', notNull: true, default: pgm.func('now()') },
  });
  pgm.addConstraint('booking', 'booking_provider_idem_uk', {
    unique: ['provider_id', 'idempotency_key'],
  });
  pgm.createIndex('booking', ['vehicle_id', 'status']);
};

export const down = (pgm: MigrationBuilder): void => {
  pgm.dropTable('booking');
  pgm.dropTable('pricing_rule');
};
```

> `bigint` columns return as strings from `pg`; the repo casts with `Number(...)`. Amounts stay well within `Number.MAX_SAFE_INTEGER` for minor units.

- [ ] **Step 2: Run migrations**

Run:

```
npm -w @car-rental/bookings run migrate
TEST_DATABASE_URL=postgres://sotsys046@localhost:5432/car_rental_test npm -w @car-rental/bookings run migrate:test
```

Expected: "Migrations complete!" (depends on `provider`, `vehicle`, `branch`, `customer` from earlier migrations in the same DB).

- [ ] **Step 3: Commit**

```bash
git add services/bookings/migrations
git commit -m "feat(bookings): migration for pricing_rule and booking"
```

---

## Task 4: Pure pricing module

**Files:**

- Create: `services/bookings/src/lib/pricing.ts`
- Test: `services/bookings/tests/unit/pricing.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { periodsBetween, quote } from '../../src/lib/pricing.js';

describe('pricing', () => {
  it('counts inclusive days for DAILY', () => {
    expect(periodsBetween('DAILY', '2026-07-01', '2026-07-03')).toBe(3);
  });
  it('counts weeks (ceil) for WEEKLY', () => {
    expect(periodsBetween('WEEKLY', '2026-07-01', '2026-07-08')).toBe(2); // 8 days -> 2 weeks
  });
  it('quotes subtotal = rate * periods, tax 0 in this phase', () => {
    const q = quote('DAILY', '2026-07-01', '2026-07-03', { amount: 5000, currency: 'AED' });
    expect(q.subtotal).toEqual({ amount: 15000, currency: 'AED' });
    expect(q.tax).toEqual({ amount: 0, currency: 'AED' });
    expect(q.total).toEqual({ amount: 15000, currency: 'AED' });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/bookings exec vitest run tests/unit/pricing.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `services/bookings/src/lib/pricing.ts`**

```ts
import type { Money, RentalPlan } from '@car-rental/shared-types';

const MS_PER_DAY = 86_400_000;
const PERIOD_DAYS: Record<RentalPlan, number> = {
  DAILY: 1,
  WEEKLY: 7,
  MONTHLY: 30,
  LONG_TERM: 30,
};

const inclusiveDays = (from: string, to: string): number => {
  const start = Date.parse(`${from}T00:00:00Z`);
  const end = Date.parse(`${to}T00:00:00Z`);
  return Math.floor((end - start) / MS_PER_DAY) + 1;
};

export const periodsBetween = (plan: RentalPlan, from: string, to: string): number => {
  const days = inclusiveDays(from, to);
  return Math.max(1, Math.ceil(days / PERIOD_DAYS[plan]));
};

export interface Quote {
  subtotal: Money;
  tax: Money;
  total: Money;
}

export const quote = (plan: RentalPlan, from: string, to: string, rate: Money): Quote => {
  const periods = periodsBetween(plan, from, to);
  const subtotalAmount = rate.amount * periods;
  // Tax/VAT is open decision #6 — 0 in this phase, finalized in Phase 4.
  const taxAmount = 0;
  return {
    subtotal: { amount: subtotalAmount, currency: rate.currency },
    tax: { amount: taxAmount, currency: rate.currency },
    total: { amount: subtotalAmount + taxAmount, currency: rate.currency },
  };
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/bookings exec vitest run tests/unit/pricing.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add services/bookings/src/lib services/bookings/tests/unit/pricing.test.ts
git commit -m "feat(bookings): pure pricing module (periods + quote)"
```

---

## Task 5: Schemas

**Files:**

- Create: `services/bookings/src/schemas/booking.schemas.ts`
- Test: `services/bookings/tests/unit/schemas.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import {
  createBookingSchema,
  createPricingRuleSchema,
  transitionSchema,
} from '../../src/schemas/booking.schemas.js';

const validBooking = {
  customerId: '11111111-1111-1111-1111-111111111111',
  vehicleId: '22222222-2222-2222-2222-222222222222',
  pickupBranchId: '33333333-3333-3333-3333-333333333333',
  dropoffBranchId: '33333333-3333-3333-3333-333333333333',
  plan: 'DAILY',
  startDate: '2026-07-01',
  endDate: '2026-07-03',
};

describe('booking schemas', () => {
  it('accepts a valid booking', () => {
    expect(createBookingSchema.safeParse(validBooking).success).toBe(true);
  });
  it('rejects end before start', () => {
    expect(
      createBookingSchema.safeParse({
        ...validBooking,
        startDate: '2026-07-05',
        endDate: '2026-07-01',
      }).success,
    ).toBe(false);
  });
  it('rejects an unknown plan', () => {
    expect(createBookingSchema.safeParse({ ...validBooking, plan: 'HOURLY' }).success).toBe(false);
  });
  it('pricing rule needs a positive integer rate', () => {
    expect(
      createPricingRuleSchema.safeParse({
        vehicleId: '22222222-2222-2222-2222-222222222222',
        plan: 'DAILY',
        rateMinor: 5000,
        currency: 'AED',
      }).success,
    ).toBe(true);
    expect(
      createPricingRuleSchema.safeParse({
        vehicleId: '22222222-2222-2222-2222-222222222222',
        plan: 'DAILY',
        rateMinor: -1,
        currency: 'AED',
      }).success,
    ).toBe(false);
  });
  it('transition requires a known target status', () => {
    expect(transitionSchema.safeParse({ to: 'CONFIRMED' }).success).toBe(true);
    expect(transitionSchema.safeParse({ to: 'PENDING' }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/bookings exec vitest run tests/unit/schemas.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `services/bookings/src/schemas/booking.schemas.ts`**

```ts
import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const createBookingSchema = z
  .object({
    customerId: z.string().uuid(),
    vehicleId: z.string().uuid(),
    pickupBranchId: z.string().uuid(),
    dropoffBranchId: z.string().uuid(),
    plan: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'LONG_TERM']),
    startDate: isoDate,
    endDate: isoDate,
  })
  .refine((v) => v.startDate <= v.endDate, {
    message: 'endDate must be on or after startDate',
    path: ['endDate'],
  });

export const createPricingRuleSchema = z.object({
  vehicleId: z.string().uuid(),
  plan: z.enum(['DAILY', 'WEEKLY', 'MONTHLY', 'LONG_TERM']),
  rateMinor: z.number().int().nonnegative(),
  currency: z.string().length(3),
});

// Transitions the provider/staff can request directly. CONFIRMED is normally
// driven by Phase 4 payments, but is allowed here for COD/manual confirm.
export const transitionSchema = z.object({
  to: z.enum(['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']),
});

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type CreatePricingRuleInput = z.infer<typeof createPricingRuleSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/bookings exec vitest run tests/unit/schemas.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add services/bookings/src/schemas services/bookings/tests/unit/schemas.test.ts
git commit -m "feat(bookings): zod schemas for booking, pricing rule, transition"
```

---

## Task 6: Repositories (pricing rule + booking with overlap check)

**Files:**

- Create: `services/bookings/src/repositories/pricingRule.repo.ts`, `booking.repo.ts`

- [ ] **Step 1: Create `services/bookings/src/repositories/pricingRule.repo.ts`**

```ts
import type { Db } from '../db/client.js';

export interface PricingRuleRow {
  id: string;
  provider_id: string;
  vehicle_id: string;
  plan: string;
  rate_minor: string; // bigint as string
  currency: string;
  created_at: string;
  updated_at: string;
}

export const pricingRuleRepo = {
  async create(
    db: Db,
    providerId: string,
    vehicleId: string,
    plan: string,
    rateMinor: number,
    currency: string,
  ): Promise<PricingRuleRow> {
    const { rows } = await db.query<PricingRuleRow>(
      `INSERT INTO pricing_rule (provider_id, vehicle_id, plan, rate_minor, currency)
       VALUES ($1,$2,$3,$4,$5)
       RETURNING id, provider_id, vehicle_id, plan, rate_minor, currency, created_at, updated_at`,
      [providerId, vehicleId, plan, rateMinor, currency],
    );
    return rows[0]!;
  },
  async find(
    db: Db,
    providerId: string,
    vehicleId: string,
    plan: string,
  ): Promise<PricingRuleRow | null> {
    const { rows } = await db.query<PricingRuleRow>(
      `SELECT id, provider_id, vehicle_id, plan, rate_minor, currency, created_at, updated_at
       FROM pricing_rule WHERE provider_id = $1 AND vehicle_id = $2 AND plan = $3`,
      [providerId, vehicleId, plan],
    );
    return rows[0] ?? null;
  },
};
```

- [ ] **Step 2: Create `services/bookings/src/repositories/booking.repo.ts`**

```ts
import type { Db } from '../db/client.js';

export interface BookingRow {
  id: string;
  provider_id: string;
  customer_id: string;
  vehicle_id: string;
  pickup_branch_id: string;
  dropoff_branch_id: string;
  plan: string;
  start_date: string;
  end_date: string;
  status: string;
  subtotal_minor: string;
  tax_minor: string;
  total_minor: string;
  currency: string;
  created_at: string;
  updated_at: string;
}

const COLS = `id, provider_id, customer_id, vehicle_id, pickup_branch_id, dropoff_branch_id,
  plan, to_char(start_date,'YYYY-MM-DD') as start_date, to_char(end_date,'YYYY-MM-DD') as end_date,
  status, subtotal_minor, tax_minor, total_minor, currency, created_at, updated_at`;

export interface InsertBooking {
  customerId: string;
  vehicleId: string;
  pickupBranchId: string;
  dropoffBranchId: string;
  plan: string;
  startDate: string;
  endDate: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  idempotencyKey: string | null;
}

export const bookingRepo = {
  async findByIdempotencyKey(db: Db, providerId: string, key: string): Promise<BookingRow | null> {
    const { rows } = await db.query<BookingRow>(
      `SELECT ${COLS} FROM booking WHERE provider_id = $1 AND idempotency_key = $2`,
      [providerId, key],
    );
    return rows[0] ?? null;
  },
  // Overlap = same vehicle, non-terminal status, and [start,end] ranges intersect.
  async hasOverlap(
    db: Db,
    vehicleId: string,
    startDate: string,
    endDate: string,
  ): Promise<boolean> {
    const { rows } = await db.query<{ exists: boolean }>(
      `SELECT EXISTS(
         SELECT 1 FROM booking
         WHERE vehicle_id = $1
           AND status IN ('PENDING','CONFIRMED','IN_PROGRESS')
           AND start_date <= $3 AND end_date >= $2
       ) AS exists`,
      [vehicleId, startDate, endDate],
    );
    return rows[0]!.exists;
  },
  async insert(db: Db, providerId: string, b: InsertBooking): Promise<BookingRow> {
    const { rows } = await db.query<BookingRow>(
      `INSERT INTO booking (provider_id, customer_id, vehicle_id, pickup_branch_id, dropoff_branch_id,
         plan, start_date, end_date, subtotal_minor, tax_minor, total_minor, currency, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING ${COLS}`,
      [
        providerId,
        b.customerId,
        b.vehicleId,
        b.pickupBranchId,
        b.dropoffBranchId,
        b.plan,
        b.startDate,
        b.endDate,
        b.subtotalMinor,
        b.taxMinor,
        b.totalMinor,
        b.currency,
        b.idempotencyKey,
      ],
    );
    return rows[0]!;
  },
  async findById(db: Db, providerId: string, id: string): Promise<BookingRow | null> {
    const { rows } = await db.query<BookingRow>(
      `SELECT ${COLS} FROM booking WHERE provider_id = $1 AND id = $2`,
      [providerId, id],
    );
    return rows[0] ?? null;
  },
  async updateStatus(
    db: Db,
    providerId: string,
    id: string,
    status: string,
  ): Promise<BookingRow | null> {
    const { rows } = await db.query<BookingRow>(
      `UPDATE booking SET status = $3, updated_at = now() WHERE provider_id = $1 AND id = $2 RETURNING ${COLS}`,
      [providerId, id, status],
    );
    return rows[0] ?? null;
  },
  async listByProvider(db: Db, providerId: string): Promise<BookingRow[]> {
    const { rows } = await db.query<BookingRow>(
      `SELECT ${COLS} FROM booking WHERE provider_id = $1 ORDER BY created_at DESC`,
      [providerId],
    );
    return rows;
  },
};
```

- [ ] **Step 3: Commit**

```bash
git add services/bookings/src/repositories
git commit -m "feat(bookings): pricing-rule + booking repositories with overlap check"
```

---

## Task 7: Service layer — lifecycle, availability, pricing

**Files:**

- Create: `services/bookings/src/services/booking.service.ts`

- [ ] **Step 1: Create `services/bookings/src/services/booking.service.ts`**

```ts
import { ErrorCode, BookingStatus, type Booking, type PricingRule } from '@car-rental/shared-types';
import type { Db } from '../db/client.js';
import { quote } from '../lib/pricing.js';
import { pricingRuleRepo, type PricingRuleRow } from '../repositories/pricingRule.repo.js';
import { bookingRepo, type BookingRow } from '../repositories/booking.repo.js';
import type { CreateBookingInput } from '../schemas/booking.schemas.js';

export class BookingError extends Error {
  constructor(
    public status: number,
    public code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

// Allowed forward transitions. Terminal states have none.
const ALLOWED: Record<string, BookingStatus[]> = {
  PENDING: [BookingStatus.CONFIRMED, BookingStatus.CANCELLED],
  CONFIRMED: [BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED],
  IN_PROGRESS: [BookingStatus.COMPLETED],
  COMPLETED: [],
  CANCELLED: [],
};

const toBooking = (r: BookingRow): Booking => ({
  id: r.id,
  providerId: r.provider_id,
  customerId: r.customer_id,
  vehicleId: r.vehicle_id,
  pickupBranchId: r.pickup_branch_id,
  dropoffBranchId: r.dropoff_branch_id,
  plan: r.plan as Booking['plan'],
  startDate: r.start_date,
  endDate: r.end_date,
  status: r.status as BookingStatus,
  subtotal: { amount: Number(r.subtotal_minor), currency: r.currency },
  tax: { amount: Number(r.tax_minor), currency: r.currency },
  total: { amount: Number(r.total_minor), currency: r.currency },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toPricingRule = (r: PricingRuleRow): PricingRule => ({
  id: r.id,
  providerId: r.provider_id,
  vehicleId: r.vehicle_id,
  plan: r.plan as PricingRule['plan'],
  rate: { amount: Number(r.rate_minor), currency: r.currency },
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

export const bookingService = {
  async createPricingRule(
    db: Db,
    providerId: string,
    input: { vehicleId: string; plan: string; rateMinor: number; currency: string },
  ): Promise<PricingRule> {
    const row = await pricingRuleRepo.create(
      db,
      providerId,
      input.vehicleId,
      input.plan,
      input.rateMinor,
      input.currency,
    );
    return toPricingRule(row);
  },

  async createBooking(
    db: Db,
    providerId: string,
    input: CreateBookingInput,
    idempotencyKey: string | null,
  ): Promise<Booking> {
    if (idempotencyKey) {
      const existing = await bookingRepo.findByIdempotencyKey(db, providerId, idempotencyKey);
      if (existing) return toBooking(existing); // idempotent replay
    }
    const rule = await pricingRuleRepo.find(db, providerId, input.vehicleId, input.plan);
    if (!rule) {
      throw new BookingError(
        400,
        ErrorCode.PRICING_RULE_NOT_FOUND,
        'No pricing rule for this vehicle + plan',
      );
    }
    if (await bookingRepo.hasOverlap(db, input.vehicleId, input.startDate, input.endDate)) {
      throw new BookingError(
        409,
        ErrorCode.VEHICLE_UNAVAILABLE,
        'Vehicle is already booked for that window',
      );
    }
    const q = quote(input.plan, input.startDate, input.endDate, {
      amount: Number(rule.rate_minor),
      currency: rule.currency,
    });
    const row = await bookingRepo.insert(db, providerId, {
      customerId: input.customerId,
      vehicleId: input.vehicleId,
      pickupBranchId: input.pickupBranchId,
      dropoffBranchId: input.dropoffBranchId,
      plan: input.plan,
      startDate: input.startDate,
      endDate: input.endDate,
      subtotalMinor: q.subtotal.amount,
      taxMinor: q.tax.amount,
      totalMinor: q.total.amount,
      currency: q.total.currency,
      idempotencyKey,
    });
    return toBooking(row);
  },

  async getBooking(db: Db, providerId: string, id: string): Promise<Booking> {
    const row = await bookingRepo.findById(db, providerId, id);
    if (!row) throw new BookingError(404, ErrorCode.BOOKING_NOT_FOUND, 'Booking not found');
    return toBooking(row);
  },

  async listBookings(db: Db, providerId: string): Promise<Booking[]> {
    return (await bookingRepo.listByProvider(db, providerId)).map(toBooking);
  },

  async transition(db: Db, providerId: string, id: string, to: BookingStatus): Promise<Booking> {
    const current = await bookingRepo.findById(db, providerId, id);
    if (!current) throw new BookingError(404, ErrorCode.BOOKING_NOT_FOUND, 'Booking not found');
    const allowed = ALLOWED[current.status] ?? [];
    if (!allowed.includes(to)) {
      throw new BookingError(
        409,
        ErrorCode.INVALID_TRANSITION,
        `Cannot move ${current.status} -> ${to}`,
      );
    }
    const updated = await bookingRepo.updateStatus(db, providerId, id, to);
    return toBooking(updated!);
  },
};
```

- [ ] **Step 2: Commit**

```bash
git add services/bookings/src/services
git commit -m "feat(bookings): service with lifecycle transitions, availability, pricing"
```

---

## Task 8: Controllers + routes; integration test

**Files:**

- Create: `services/bookings/src/controllers/pricingRule.controller.ts`, `booking.controller.ts`
- Create: `services/bookings/src/routes/bookings.routes.ts`
- Create: `services/bookings/tests/helpers/db.ts`, `services/bookings/tests/bookings.integration.test.ts`

- [ ] **Step 1: Create `services/bookings/tests/helpers/db.ts`**

```ts
import { Pool } from 'pg';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://sotsys046@localhost:5432/car_rental_test';
process.env.DATABASE_URL = url;
process.env.JWT_ACCESS_SECRET ??=
  'd0e1b126d8e34efae7e0af1c7b9628c5f676300808960fc6c6f942288bcc96f4';

export const testPool = new Pool({ connectionString: url });

export const truncateAll = async (): Promise<void> => {
  await testPool.query(
    'TRUNCATE booking, pricing_rule, vehicle, branch, vehicle_category, customer, provider RESTART IDENTITY CASCADE',
  );
};

// Build a full provider+customer+category+branch+vehicle fixture and return ids.
export const seedFixture = async (): Promise<{
  providerId: string;
  customerId: string;
  vehicleId: string;
  branchId: string;
}> => {
  const p = await testPool.query<{ id: string }>(
    "INSERT INTO provider (name, slug, default_locale) VALUES ('Demo','demo','en') RETURNING id",
  );
  const providerId = p.rows[0]!.id;
  const c = await testPool.query<{ id: string }>(
    `INSERT INTO customer (provider_id, email, password_hash, first_name, last_name)
     VALUES ($1,'c@c.com','x','C','One') RETURNING id`,
    [providerId],
  );
  const cat = await testPool.query<{ id: string }>(
    `INSERT INTO vehicle_category (provider_id, name) VALUES ($1,'Econ') RETURNING id`,
    [providerId],
  );
  const br = await testPool.query<{ id: string }>(
    `INSERT INTO branch (provider_id, name, timezone) VALUES ($1,'Main','UTC') RETURNING id`,
    [providerId],
  );
  const v = await testPool.query<{ id: string }>(
    `INSERT INTO vehicle (provider_id, category_id, branch_id, make, model, year, transmission, fuel, plate)
     VALUES ($1,$2,$3,'T','Corolla',2022,'AUTOMATIC','PETROL','P-1') RETURNING id`,
    [providerId, cat.rows[0]!.id, br.rows[0]!.id],
  );
  return {
    providerId,
    customerId: c.rows[0]!.id,
    vehicleId: v.rows[0]!.id,
    branchId: br.rows[0]!.id,
  };
};
```

- [ ] **Step 2: Write the failing integration test**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { truncateAll, seedFixture } from './helpers/db.js';
import { createApp } from '../src/app.js';

const app = createApp();
const tokenFor = (providerId: string): string =>
  jwt.sign({ sub: 'staff-1', providerId, userType: 'staff' }, process.env.JWT_ACCESS_SECRET!, {
    expiresIn: '15m',
  });

describe('bookings integration', () => {
  let ctx: Awaited<ReturnType<typeof seedFixture>>;
  let auth: string;
  beforeEach(async () => {
    await truncateAll();
    ctx = await seedFixture();
    auth = `Bearer ${tokenFor(ctx.providerId)}`;
  });

  const body = () => ({
    customerId: ctx.customerId,
    vehicleId: ctx.vehicleId,
    pickupBranchId: ctx.branchId,
    dropoffBranchId: ctx.branchId,
    plan: 'DAILY',
    startDate: '2026-07-01',
    endDate: '2026-07-03',
  });

  it('rejects booking with no pricing rule (400 PRICING_RULE_NOT_FOUND)', async () => {
    const res = await request(app).post('/api/v1/bookings').set('Authorization', auth).send(body());
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PRICING_RULE_NOT_FOUND');
  });

  it('prices and creates a PENDING booking once a rule exists', async () => {
    await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', auth)
      .send({ vehicleId: ctx.vehicleId, plan: 'DAILY', rateMinor: 5000, currency: 'AED' });
    const res = await request(app).post('/api/v1/bookings').set('Authorization', auth).send(body());
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.total).toEqual({ amount: 15000, currency: 'AED' }); // 3 days * 5000
  });

  it('rejects an overlapping booking (409 VEHICLE_UNAVAILABLE)', async () => {
    await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', auth)
      .send({ vehicleId: ctx.vehicleId, plan: 'DAILY', rateMinor: 5000, currency: 'AED' });
    await request(app).post('/api/v1/bookings').set('Authorization', auth).send(body());
    const res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth)
      .send({ ...body(), startDate: '2026-07-02', endDate: '2026-07-04' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('VEHICLE_UNAVAILABLE');
  });

  it('replays the same booking for a repeated Idempotency-Key', async () => {
    await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', auth)
      .send({ vehicleId: ctx.vehicleId, plan: 'DAILY', rateMinor: 5000, currency: 'AED' });
    const first = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth)
      .set('Idempotency-Key', 'abc')
      .send(body());
    const second = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth)
      .set('Idempotency-Key', 'abc')
      .send(body());
    expect(second.status).toBe(201);
    expect(second.body.data.id).toBe(first.body.data.id);
  });

  it('enforces the lifecycle: PENDING->CONFIRMED->IN_PROGRESS->COMPLETED, rejects illegal jump', async () => {
    await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', auth)
      .send({ vehicleId: ctx.vehicleId, plan: 'DAILY', rateMinor: 5000, currency: 'AED' });
    const created = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth)
      .send(body());
    const id = created.body.data.id;

    const bad = await request(app)
      .post(`/api/v1/bookings/${id}/transition`)
      .set('Authorization', auth)
      .send({ to: 'COMPLETED' });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe('INVALID_TRANSITION');

    for (const to of ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED']) {
      const ok = await request(app)
        .post(`/api/v1/bookings/${id}/transition`)
        .set('Authorization', auth)
        .send({ to });
      expect(ok.status).toBe(200);
      expect(ok.body.data.status).toBe(to);
    }
  });

  it('rejects an invalid window at the schema boundary (400)', async () => {
    const res = await request(app)
      .post('/api/v1/bookings')
      .set('Authorization', auth)
      .send({ ...body(), startDate: '2026-07-05', endDate: '2026-07-01' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm -w @car-rental/bookings exec vitest run tests/bookings.integration.test.ts`
Expected: FAIL — controllers/routes missing.

- [ ] **Step 4: Create `services/bookings/src/controllers/pricingRule.controller.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { bookingService } from '../services/booking.service.js';
import { createPricingRuleSchema } from '../schemas/booking.schemas.js';

export const pricingRuleController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = createPricingRuleSchema.safeParse(req.body);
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
      const data = await bookingService.createPricingRule(pool, req.user!.providerId, parsed.data);
      res.status(201).json({ data });
    } catch (e) {
      next(e);
    }
  },
};
```

- [ ] **Step 5: Create `services/bookings/src/controllers/booking.controller.ts`**

```ts
import type { Request, Response, NextFunction } from 'express';
import { ErrorCode, BookingStatus } from '@car-rental/shared-types';
import { pool } from '../db/client.js';
import { bookingService } from '../services/booking.service.js';
import { createBookingSchema, transitionSchema } from '../schemas/booking.schemas.js';

export const bookingController = {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = createBookingSchema.safeParse(req.body);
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
      const key = req.header('idempotency-key') ?? null;
      const data = await bookingService.createBooking(pool, req.user!.providerId, parsed.data, key);
      res.status(201).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async get(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await bookingService.getBooking(pool, req.user!.providerId, req.params.id!);
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async list(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await bookingService.listBookings(pool, req.user!.providerId);
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
  async transition(req: Request, res: Response, next: NextFunction): Promise<void> {
    const parsed = transitionSchema.safeParse(req.body);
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
      const data = await bookingService.transition(
        pool,
        req.user!.providerId,
        req.params.id!,
        parsed.data.to as BookingStatus,
      );
      res.status(200).json({ data });
    } catch (e) {
      next(e);
    }
  },
};
```

- [ ] **Step 6: Create `services/bookings/src/routes/bookings.routes.ts`**

```ts
import { Router } from 'express';
import { requireAuth } from '@car-rental/service-auth';
import { pricingRuleController } from '../controllers/pricingRule.controller.js';
import { bookingController } from '../controllers/booking.controller.js';

export const bookingsRoutes = Router();

bookingsRoutes.use(requireAuth);

bookingsRoutes.post('/pricing-rules', pricingRuleController.create);

bookingsRoutes.post('/bookings', bookingController.create);
bookingsRoutes.get('/bookings', bookingController.list);
bookingsRoutes.get('/bookings/:id', bookingController.get);
bookingsRoutes.post('/bookings/:id/transition', bookingController.transition);
```

- [ ] **Step 7: Run the integration test to verify it passes**

Run: `npm -w @car-rental/bookings exec vitest run tests/bookings.integration.test.ts`
Expected: PASS (6 tests). If "relation does not exist", run the Task 3 migrate:test first.

- [ ] **Step 8: Commit**

```bash
git add services/bookings/src/controllers services/bookings/src/routes services/bookings/tests/helpers services/bookings/tests/bookings.integration.test.ts
git commit -m "feat(bookings): controllers + routes with integration tests"
```

---

## Task 9: Tenant-isolation test + final verification

**Files:**

- Create: `services/bookings/tests/tenant-isolation.test.ts`
- Create: `services/bookings/scripts/seed.ts`

- [ ] **Step 1: Write the tenant-isolation test**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { testPool, truncateAll, seedFixture } from './helpers/db.js';
import { createApp } from '../src/app.js';

const app = createApp();
const tokenFor = (providerId: string): string =>
  jwt.sign({ sub: 'staff-1', providerId, userType: 'staff' }, process.env.JWT_ACCESS_SECRET!, {
    expiresIn: '15m',
  });

describe('bookings tenant isolation', () => {
  let ctx: Awaited<ReturnType<typeof seedFixture>>;
  let otherProvider: string;
  let bookingId: string;

  beforeEach(async () => {
    await truncateAll();
    ctx = await seedFixture();
    const auth = `Bearer ${tokenFor(ctx.providerId)}`;
    await request(app)
      .post('/api/v1/pricing-rules')
      .set('Authorization', auth)
      .send({ vehicleId: ctx.vehicleId, plan: 'DAILY', rateMinor: 5000, currency: 'AED' });
    const b = await request(app).post('/api/v1/bookings').set('Authorization', auth).send({
      customerId: ctx.customerId,
      vehicleId: ctx.vehicleId,
      pickupBranchId: ctx.branchId,
      dropoffBranchId: ctx.branchId,
      plan: 'DAILY',
      startDate: '2026-07-01',
      endDate: '2026-07-03',
    });
    bookingId = b.body.data.id;
    const op = await testPool.query<{ id: string }>(
      "INSERT INTO provider (name, slug, default_locale) VALUES ('Other','other','en') RETURNING id",
    );
    otherProvider = op.rows[0]!.id;
  });

  it('another provider cannot read this booking (404)', async () => {
    const res = await request(app)
      .get(`/api/v1/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${tokenFor(otherProvider)}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('BOOKING_NOT_FOUND');
  });

  it('another provider cannot transition this booking (404)', async () => {
    const res = await request(app)
      .post(`/api/v1/bookings/${bookingId}/transition`)
      .set('Authorization', `Bearer ${tokenFor(otherProvider)}`)
      .send({ to: 'CONFIRMED' });
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run test to verify it passes**

Run: `npm -w @car-rental/bookings exec vitest run tests/tenant-isolation.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 3: Create `services/bookings/scripts/seed.ts`**

```ts
import { pool } from '../src/db/client.js';

async function main(): Promise<void> {
  const { rows } = await pool.query<{ id: string }>(
    `SELECT v.id, v.provider_id FROM vehicle v
     JOIN provider p ON p.id = v.provider_id WHERE p.slug = 'demo' LIMIT 1`,
  );
  const vehicle = rows[0] as { id: string; provider_id: string } | undefined;
  if (!vehicle) throw new Error('No demo vehicle — run the fleet seed first.');
  await pool.query(
    `INSERT INTO pricing_rule (provider_id, vehicle_id, plan, rate_minor, currency)
     VALUES ($1,$2,'DAILY',5000,'AED')
     ON CONFLICT (vehicle_id, plan) DO NOTHING`,
    [vehicle.provider_id, vehicle.id],
  );
  // eslint-disable-next-line no-console
  console.log(`Seeded DAILY pricing rule for vehicle ${vehicle.id}`);
  await pool.end();
}

void main();
```

- [ ] **Step 4: Whole-service verification**

Run: `npm -w @car-rental/bookings run build && npm -w @car-rental/bookings run test`
Expected: build clean; all suites green (pricing + schemas + integration + tenant-isolation).

- [ ] **Step 5: Format + commit**

```bash
npm run format
git add services/bookings/tests/tenant-isolation.test.ts services/bookings/scripts/seed.ts
git commit -m "test(bookings): tenant isolation + seed + verification"
```

---

## Self-Review

**Spec coverage (PRD):**

- 6.4 Booking Customization (dates, pickup/dropoff, scheduling) → create endpoint + window validation. ✔ (API; mobile UI Phase 14)
- 6.5 Flexible Rental Plans (daily/weekly/monthly/long-term) → `RentalPlan` + pricing periods. ✔
- 6.7 Streamlined Checkout (itemized summary) → `quote` returns subtotal/tax/total; payment in Phase 4. ✔ (calc)
- 7.4 Real-Time Booking Processing (accept/reject, workflow) → transition endpoint (CONFIRMED/CANCELLED/IN_PROGRESS/COMPLETED); realtime push in Phase 6. ✔
- 7.5 Booking Management (lifecycle, history) → list + get + transition. ✔
- 7.8 base pricing → `pricing_rule` + `quote`; dynamic/seasonal in Phase 7. ✔ (base)
- §8.2 multi-tenancy → providerId from JWT, per-repo filter, Task 9 test. ✔
- §9 entities Booking, PricingRule → Task 1 + 3. ✔
- CLAUDE.md §7.2 idempotency on create → Idempotency-Key replay test. ✔

**Documented scope cuts:** Tax/VAT = 0 (decision #6, finalized Phase 4). "Prep time" (7.4) and provider comms (7.5) deferred to the Phase-3 web screens / Phase 11. Customer-facing creation uses the staff token in tests; real customer auth context arrives with the mobile app (Phase 14) — the endpoint already trusts `providerId` from the JWT and takes `customerId` in the body for now (a customer-scoped variant is added in Phase 14).

**Placeholder scan:** none. ✔

**Type consistency:** `Booking`/`PricingRule` shapes match shared-types (Task 1), mappers (Task 7), repos (Task 6). `BookingStatus`/`RentalPlan` reused from shared-types. `quote()` signature consistent between `pricing.ts` (Task 4) and the service (Task 7). Error codes all defined in Task 1. ✔

---

_Phase 3 of the roadmap. Next: Phase 4 — Payments, which transitions bookings to `CONFIRMED` and finalizes Tax/VAT, depending on the `Booking` type + transition endpoint introduced here._
