# CLAUDE.md — Car Rental Platform

> Project guide for Claude (and human developers) working on the **Space-O Car Rental Platform** — a white-label, OTP-driven car rental solution with a customer mobile app and a service-provider web dashboard.

This document is the single source of truth for *how* we build this product. Read it before opening code. If anything here is wrong or out of date, fix it in the same change.

---

## 1. Project Overview

- **Client:** Nael Mattar
- **Type:** Mobile + Web-based white-label car rental platform
- **SOW reference:** `Space-O_Car_Rental_Platform_Key_Features_(SOW)_Information_07-08-2025.docx 1.pdf`
- **Versioning baseline:** SOW v1.0 (2025-08-07)
- **Primary differentiator:** OTP-based lock box for keyless vehicle handover — no physical key exchange at pickup
- **Languages:** Arabic + English (RTL must work end-to-end)
- **Deployment model:** White-label — each service provider gets their own branded build/tenant

### What we are NOT building
- A marketplace/aggregator across multiple rental providers
- A peer-to-peer (P2P) car-sharing platform
- A ride-hailing or chauffeur service
- A consumer admin app — service providers use **web only**, customers use **mobile only**

If a feature request crosses these lines, stop and confirm with the requester before coding.

---

## 2. Engineering Principles

These four principles override convenience. They come first because most LLM/dev mistakes on this project will be caught by following them.

### 2.1 Think Before Coding
- State your assumptions out loud before writing code. If two interpretations of the request are reasonable, present both — don't pick silently.
- For anything touching **bookings, payments, or OTP issuance**, write the plan first (inputs, outputs, failure modes, idempotency keys) and get it confirmed before implementing.
- If you don't understand the existing code path, read it end-to-end before editing.

### 2.2 Simplicity First
- Write the minimum code that satisfies the stated requirement.
- No speculative features, no "future-proofing" abstractions, no config knobs for cases nobody asked for.
- Self-audit: would a senior engineer call this overcomplicated? If yes, simplify.
- Three similar lines beat a premature abstraction.

### 2.3 Surgical Changes
- Limit edits to what the task requires. Match existing patterns; do not "improve" adjacent code on the side.
- Don't remove pre-existing dead code unless asked.
- Don't reformat files you didn't otherwise touch.
- Don't rename things "for clarity" mid-task.

### 2.4 Goal-Driven Execution
- Translate vague requests into testable outcomes before you start. ("Add filter" → "Filter results by `transmission` enum on `GET /vehicles`, covered by 1 unit + 1 e2e test.")
- For multi-step work, write a short plan with verification checkpoints so a reviewer (human or AI) can iterate without re-asking for context.
- Done = the verifiable outcome holds, not "I wrote the code."

---

The platform has **exactly two roles**. Do not invent a third (no separate "admin" persona unless explicitly added by the SOW).

### 3.1 Customer (mobile app)
`Download app → Register → Browse vehicles → Pick dates & locations → Customize booking → Checkout → Pay → Receive OTP → Pick up vehicle via OTP → Return vehicle → Optional rating`

### 3.2 Service Provider (web dashboard)
`Login → Manage fleet catalog → Set pricing & availability → Process bookings → Generate OTPs → Track rentals → Handle support → Run reports`

### 3.3 The OTP Lock Box Flow (critical path)
1. Customer completes payment → booking state becomes `CONFIRMED`.
2. System (or provider) generates a single-use OTP tied to: `bookingId`, `vehicleId`, `lockBoxId`, `validFrom`, `validUntil`.
3. OTP is delivered via push + SMS shortly before `pickupTime`.
4. Customer enters OTP at the lock box → keys released → digital contract signed → booking state becomes `IN_PROGRESS`.
5. On return: provider inspects vehicle → booking state becomes `COMPLETED` → receipt issued.

**Rules:**
- OTPs are **single-use** and **time-bound**. Never reuse, never log in plaintext.
- OTP issuance must be **idempotent** per booking — retries must not produce multiple valid OTPs.
- All OTP events (`issued`, `delivered`, `consumed`, `expired`, `regenerated`) must be auditable.

---

## 4. Feature Inventory

Use this as the canonical feature list. If a ticket mentions a feature not in this list, flag it as scope-change before coding.

### 4.1 Customer (mobile app)
- Registration & Authentication (Google / Apple / Facebook / phone / email)
- Vehicle Browse & Search (filters: price, type, transmission, fuel, availability)
- Vehicle Details & Specifications
- Booking Customization (dates, pickup/drop-off locations, scheduling)
- Flexible Rental Plans (daily, weekly, monthly, long-term)
- Pickup & Drop-off Options (multi-branch, mapping)
- Streamlined Checkout (extras, summary)
- Payment Processing (cards via gateway + cash-on-delivery)
- OTP-Based Vehicle Access (lock box + digital contract)
- Real-Time Booking Tracking
- Rental History Management (rebook, receipts)
- Loyalty & Rewards Program (provider-specific)
- Address Management (saved pickup/drop-off addresses)
- Notification System (push: confirmation, OTP, availability, payment, promos)
- Digital Documentation (contracts, agreements, receipts)
- Emergency Support (contact + during-rental support)

### 4.2 Service Provider (web dashboard)
- Admin Authentication & Dashboard (KPIs: bookings, fleet, revenue)
- Fleet Catalog Management (CRUD: vehicles, images, specs, pricing, availability, maintenance)
- Vehicle Category Management (economy, luxury, SUV, etc.)
- Real-Time Booking Processing (accept/reject, prep time, workflow)
- Booking Management System (full lifecycle, status, comms)
- OTP Management System (issue, track, audit pickup/return)
- Branch & Location Management (multi-branch, hours, zones)
- Pricing & Revenue Management (dynamic pricing, seasonal rates, promos, discount codes)
- Fleet Maintenance Tracking (schedule, history, inspections, condition)
- Customer Account Management
- Business Settings Configuration (hours, service areas, min rental period, cancellation policy, T&C)
- Payment & Financial Management (transactions, refunds, records)
- Marketing & Promotions (discount codes, campaigns, loyalty, push, email)
- Analytics & Reporting (revenue, fleet utilization, customer insights, popular vehicles)
- Customer Support Management (tickets, complaints, comms logs)
- Platform Configuration (system settings, branding, notification prefs)
- Insurance & Documentation (policies, registrations, permits, compliance)
- Staff Management (sub-accounts, roles, permissions, activity logs)

---

## 5. Architecture

### 5.1 High-level
- **Pattern:** Microservices (separate services for **bookings**, **payments**, **notifications**, **fleet**). Start by carving services along these seams — do not split further until a real reason appears.
- **Style:** API-first. The mobile and web frontends are independent consumers of the same REST APIs.
- **Sync model:** Real-time updates pushed via WebSockets (booking status, OTP issuance, availability changes).
- **Tenancy:** White-label means **multi-tenant**. Every persisted record must be scoped by `providerId` (tenant id). Cross-tenant reads are a security bug.

### 5.2 Suggested repository layout (monorepo)
```
/apps
  /mobile        # Customer app (React Native or Flutter — see §6)
  /web           # Service-provider dashboard (React.js)
/services
  /auth          # Registration, login, JWT issuance, social/phone/email
  /fleet         # Vehicles, categories, branches, availability
  /bookings      # Reservations, lifecycle, cancellations
  /payments      # Gateway integration, refunds, ledger
  /otp           # Lock box OTP issuance + consumption + audit
  /notifications # Push (FCM) + SMS + email
  /reporting     # Analytics aggregations
/packages
  /shared-types  # Shared TS types / API contracts
  /ui            # Shared web components (if applicable)
/infra
  /docker        # Dockerfiles, docker-compose for local dev
  /ci            # Pipeline configs
```
Do not create empty placeholder folders. Only add a service when its first endpoint is implemented.

---

## 6. Tech Stack

Locked unless a written ADR overrides it.

| Layer | Choice | Notes |
|---|---|---|
| Mobile | **React Native** (preferred) or Flutter | Pick one and stick with it. Don't mix. Default: React Native + TypeScript |
| Web | **React.js + TypeScript** | Vite-based build, functional components only |
| Backend | **Node.js + Express.js + TypeScript** | One language across the stack |
| Database | **PostgreSQL** (default) or MongoDB | Default to Postgres unless a service has clear document-store needs (e.g. flexible vehicle metadata) |
| Auth | **JWT** (access + refresh) | Short-lived access, rotating refresh; store hashed refresh tokens server-side |
| Payments | Stripe / PayPal / Local gateway | Gateway adapter pattern — never call gateway SDKs directly from controllers |
| Realtime | **Socket.io** | For booking status, OTP delivery confirmation, availability |
| SMS / OTP delivery | **Twilio** | For OTP SMS delivery (push via FCM is parallel channel) |
| File storage | AWS S3 / Cloudinary | Vehicle images, contracts, receipts |
| Maps | Google Maps API | Branch mapping, GPS |
| Push | Firebase Cloud Messaging | iOS + Android |
| API style | **REST** | Versioned: `/api/v1/...` |
| State (web/mobile) | Redux Toolkit or Context API | Redux for cross-feature state, Context for local |
| VCS | Git | Trunk-based; see §11 |
| Hosting | AWS / GCP / Azure | Container-based |

### TypeScript everywhere
JS-only files are not accepted. New code is TS strict mode (`"strict": true`). Existing JS may be migrated incrementally — but never *added*.

---

## 7. Coding Standards

### 7.1 General
- **Formatter:** Prettier — runs on save and in pre-commit. Don't argue about style; let Prettier decide.
- **Linter:** ESLint with `@typescript-eslint` (backend, web, RN). No warnings in CI.
- **Naming:** `camelCase` for variables/functions, `PascalCase` for components/types, `SCREAMING_SNAKE` for env vars.
- **File size:** If a file passes ~400 lines, that's a smell — but don't split it just to hit a number.
- **Comments:** Default to none. Only add a comment when the *why* is non-obvious (a hidden constraint, a workaround, an audited compliance rule). Never comment what the code already says.
- **Error handling:** Validate at boundaries (HTTP, queue, external API). Trust internal code. Don't wrap-rethrow for ceremony.
- **No magic numbers/strings** for domain concepts. Booking states, OTP states, rental plan types → enums in `shared-types`.

### 7.2 Backend (Node + Express)
- Route → Controller → Service → Repository. Controllers are thin (parse, validate, call service, format response).
- Services hold business rules. Repositories hold persistence. Never query the DB from a controller.
- Use **Zod** (or `class-validator`) for request validation at the controller boundary.
- Every endpoint returns `{ data, error }` shape. HTTP status codes are meaningful (don't return 200 with `error` payload).
- Idempotency: any non-GET endpoint that creates side effects (payment, OTP, booking) must accept an `Idempotency-Key` header.

### 7.3 Frontend (React / React Native)
- Functional components + hooks only. No class components.
- Co-locate component, styles, and tests in the same folder.
- Data fetching via a single layer (React Query or RTK Query) — no ad-hoc `fetch` calls inside components.
- All user-facing strings go through the i18n layer (see §10). No hard-coded English in JSX.
- RTL: every layout must work in both LTR (English) and RTL (Arabic). Use logical CSS properties (`margin-inline-start`, etc.) not directional ones.

---

## 8. API Design Standards

- **Base:** `/api/v1/<resource>`
- **Versioning:** URL-based. Breaking changes → new version, never mutate v1 contracts.
- **Auth:** `Authorization: Bearer <jwt>` on all non-public endpoints.
- **Tenant scoping:** All provider-side endpoints derive `providerId` from the JWT. Never trust a `providerId` from the request body.
- **Pagination:** Cursor-based for lists likely to grow (bookings, vehicles). `?cursor=...&limit=...`. Default limit = 20, max = 100.
- **Errors:** Consistent shape: `{ error: { code: "BOOKING_NOT_FOUND", message: "...", details?: {...} } }`. Error codes are an enum in `shared-types`.
- **Timestamps:** ISO 8601 UTC strings. Never send raw epoch ints across the wire.
- **Money:** Minor units (integer cents/fils) + ISO 4217 `currency` field. Never use floats for money.

---

## 9. Data Modeling — Core Entities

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

---

## 10. Internationalization (i18n)

- **Languages:** English (`en`) + Arabic (`ar`).
- **Library:** `i18next` (web + RN). One shared keys file per app; no duplicate keys across files.
- **RTL:** Arabic flips the layout. Test every screen in both directions.
- **Pluralization & numbers:** Use ICU MessageFormat. Don't concatenate strings.
- **Dates:** Localized via `Intl.DateTimeFormat`. Default timezone for display is the provider's configured timezone.
- **Currency:** Symbol + position varies by locale — let the formatter handle it.

---

## 11. Git, Branching & CI/CD

- **Branching:** Trunk-based. Feature branches off `main`, merged via PR.
- **Branch naming:** `feat/<scope>`, `fix/<scope>`, `chore/<scope>`. Example: `feat/otp-issuance`.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`). The why goes in the body.
- **PRs:** Small, focused, with a "Test plan" checklist. Link the SOW feature it implements.
- **CI gates (must pass before merge):** typecheck, lint, unit tests, integration tests, build.
- **No `--no-verify`.** If a hook fails, fix the cause.
- **No force-push to `main`.** Ever.

---

## 12. Testing Strategy

Mirrors the SOW commitment: unit + integration + e2e.

### 12.1 Unit
- Pure functions, services, reducers. Fast, no I/O.

### 12.2 Integration
- Real DB (Postgres via Docker), real HTTP layer, mocked external gateways only.
- **Never mock the database** in integration tests — mocked tests have masked migration failures in the past.

### 12.3 End-to-end
- **Web:** Playwright. Headed mode by default, HTML report generated and served (per user CLAUDE.md preference).
- **Mobile:** Appium on a physical device, headed mode.
- **Selectors:** Generate with `npx playwright codegen <url> --headed` first. Use `data-testid`. Never guess selectors. Never use selectors that match multiple elements.
- **Scenarios:** Always include both **positive and negative** paths unless explicitly told otherwise.
- **Reporting:** Never misreport. If a test fails, report it as failing with details.

### 12.4 Critical paths that must have e2e coverage
- Customer signup → booking → payment → OTP → pickup → return → rating
- Provider login → fleet CRUD → accept booking → issue OTP → close booking
- Refund/cancellation flow
- RTL Arabic on at least one full customer flow

---

## 13. Security & Compliance

- **PCI:** Card data never enters our infrastructure. Gateway tokenization only.
- **Auth:** Bcrypt/Argon2 for passwords. JWT access tokens ≤ 15 min. Refresh tokens rotated on use, revocable.
- **Transport:** TLS everywhere. HSTS on web.
- **Secrets:** Never in code or `.env` committed to git. Use a secret manager (AWS Secrets Manager / GCP Secret Manager) in non-dev environments. `.env.example` is committed; real `.env` is not.
- **Logging:** No PII, no card data, no OTP plaintext, no JWTs in logs. Structured logs (JSON) with request ids.
- **Rate limiting:** On auth, OTP, and payment endpoints at minimum.
- **Tenant isolation:** Repository-layer guards enforce `providerId` scoping. Add a test per repo that proves cross-tenant reads fail.
- **Insurance & licensing documents:** Treat as sensitive; access-log every read.

---

## 14. Payments

- Adapter pattern: `PaymentGateway` interface with `Stripe`, `PayPal`, `LocalGateway` implementations.
- Webhook handlers are **idempotent** (use the gateway's event id as the dedupe key).
- Reconcile gateway events against our `Payment` records nightly.
- Cash-on-delivery is a first-class payment method — the booking proceeds without a charge, and the provider marks the payment received on pickup.
- Refunds go through the gateway's API; never manipulate the ledger directly.

---

## 15. Notifications

- Three channels: **Push (FCM)**, **SMS (Twilio)**, **Email**.
- One outbound notification service. Other services emit events; the notifications service decides which channels fire.
- Templates live in the notifications service and are localized (en + ar).
- OTP delivery uses **both** push and SMS for redundancy. Log delivery status but never the OTP itself.

---

## 16. Environment & Local Development

- `.env.example` documents every required variable.
- `docker-compose.yml` brings up Postgres, Redis (if used), and a localstack/Stripe mock for offline dev.
- Seed scripts create: one provider, two branches, a small fleet, one test customer.
- Local URLs and credentials are configured in `playwright.config.ts` / `.env`. Always confirm exact URL and credentials with the user before running tests against any deployed environment.

---

## 17. Definition of Done

A change is done when **all** of these hold:

- [ ] Implements exactly the requested behavior — nothing more, nothing less.
- [ ] Typecheck, lint, unit, and integration tests pass locally.
- [ ] New behavior has at least one unit test (and an e2e test if it's a user-visible flow).
- [ ] Negative paths covered (invalid input, unauthorized, tenant boundary).
- [ ] No new TypeScript `any`, no disabled lint rules without a comment explaining why.
- [ ] No new secrets, PII, or OTP plaintext in logs.
- [ ] Strings localized (en + ar) if user-facing.
- [ ] Works in both LTR and RTL if user-facing.
- [ ] PR description links the SOW feature and includes a test plan.

If you cannot tick a box, say so explicitly — don't claim done.

---

## 18. Open Questions / Decisions To Make

Track these here as they're answered. Don't silently pick a side.

- [ ] Mobile framework: **React Native** (default) vs Flutter — confirm with client.
- [ ] Primary DB: **PostgreSQL** (default) vs MongoDB — confirm before schema work begins.
- [ ] Specific local payment gateway(s) required for the launch market.
- [ ] Lock box hardware vendor / API contract for OTP provisioning.
- [ ] SMS provider in the target region (Twilio vs local SMS gateway).
- [ ] Tax/VAT handling rules per provider locale.
- [ ] Data residency requirements (does data have to stay in a specific region?).

---

## 19. Working With Claude On This Project

- Before writing code that touches **bookings, payments, OTP, or auth**, propose a short plan and wait for confirmation.
- Before running tests against any web/mobile environment, **confirm the exact URL and credentials** with the user (per `/Users/sotsys046/CLAUDE.md`).
- Use the existing tools rather than reinventing: Read/Edit/Write/Grep/Glob over bash equivalents.
- Run Playwright in **headed mode** with an **HTML report** by default.
- Generate selectors via `playwright codegen` — do not guess.
- For bug reports going into MantisBT, confirm category/priority options against the actual instance before formatting.
- Never misreport test results.

---

*Last updated: 2026-05-30 — derived from SOW v1.0 (2025-08-07). Update this file in the same PR as any change that invalidates it.*
