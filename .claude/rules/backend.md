---
paths:
  - 'services/**/*.ts'
---

# Backend Standards (Node + Express)

> Loads when working under `services/**`. Cross-cutting principles, tech stack, and security live in the root `CLAUDE.md`.

## Layering & validation

- Route → Controller → Service → Repository. Controllers are thin (parse, validate, call service, format response).
- Services hold business rules. Repositories hold persistence. Never query the DB from a controller.
- Use **Zod** (or `class-validator`) for request validation at the controller boundary.
- Every endpoint returns `{ data, error }` shape. HTTP status codes are meaningful (don't return 200 with `error` payload).
- Idempotency: any non-GET endpoint that creates side effects (payment, OTP, booking) must accept an `Idempotency-Key` header.

## API Design Standards

- **Base:** `/api/v1/<resource>`
- **Versioning:** URL-based. Breaking changes → new version, never mutate v1 contracts.
- **Auth:** `Authorization: Bearer <jwt>` on all non-public endpoints.
- **Tenant scoping:** All provider-side endpoints derive `providerId` from the JWT. Never trust a `providerId` from the request body.
- **Pagination:** Cursor-based for lists likely to grow (bookings, vehicles). `?cursor=...&limit=...`. Default limit = 20, max = 100.
- **Errors:** Consistent shape: `{ error: { code: "BOOKING_NOT_FOUND", message: "...", details?: {...} } }`. Error codes are an enum in `shared-types`.
- **Timestamps:** ISO 8601 UTC strings. Never send raw epoch ints across the wire.
- **Money:** Minor units (integer cents/fils) + ISO 4217 `currency` field. Never use floats for money.

## Data Modeling — Core Entities

Minimum set. Each gets `id`, `providerId`, `createdAt`, `updatedAt`.

- **Provider** — tenant root (branding, settings, locale)
- **Branch** — physical pickup/drop-off location (belongs to Provider)
- **VehicleCategory** — economy, luxury, SUV, etc. (belongs to Provider)
- **Vehicle** — make, model, year, transmission, fuel, plate, images, specs (belongs to Provider + Category, currently at Branch)
- **PricingRule** — base rate + period (daily/weekly/monthly) + seasonal modifiers
- **Customer** — auth, profile, license details
- **Booking** — customer × vehicle × dates × pickup/drop-off branch × status (`PENDING → CONFIRMED → IN_PROGRESS → COMPLETED | CANCELLED`)
- **Payment** — booking × method × amount × gateway ref × status
- **Otp** — booking × lockBox × code (hashed!) × validFrom × validUntil × consumedAt
- **MaintenanceRecord** — vehicle × type × date × notes
- **Rating** — booking × score × comment
- **StaffUser** — provider sub-account with role + permissions

**Hard rules:**

- OTP codes are stored **hashed** (e.g. HMAC-SHA256 with a server-side pepper). Never plaintext, never logged.
- License numbers and license images are PII — encrypted at rest, access logged.
- Payment card data **never** touches our DB. Tokenize via gateway.

## Payments

- Adapter pattern: `PaymentGateway` interface with `Stripe`, `PayPal`, `LocalGateway` implementations.
- Webhook handlers are **idempotent** (use the gateway's event id as the dedupe key).
- Reconcile gateway events against our `Payment` records nightly.
- Cash-on-delivery is a first-class payment method — the booking proceeds without a charge, and the provider marks the payment received on pickup.
- Refunds go through the gateway's API; never manipulate the ledger directly.

## Notifications

- Three channels: **Push (FCM)**, **SMS (Twilio)**, **Email**.
- One outbound notification service. Other services emit events; the notifications service decides which channels fire.
- Templates live in the notifications service and are localized (en + ar).
- OTP delivery uses **both** push and SMS for redundancy. Log delivery status but never the OTP itself.
