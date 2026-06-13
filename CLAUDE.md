# CLAUDE.md — Car Rental Platform

> Project guide for Claude (and human developers) working on the **Space-O Car Rental Platform** — a white-label, OTP-driven car rental solution with a customer mobile app and a service-provider web dashboard.

This document is the single source of truth for _how_ we build this product. Read it before opening code. If anything here is wrong or out of date, fix it in the same change.

**Path-scoped detail loads on demand** — to keep this file small, area-specific standards live in `.claude/rules/` and load automatically when you open matching files:

- `.claude/rules/backend.md` → `services/**` (layering, API design, data model, payments, notifications)
- `.claude/rules/frontend.md` → `apps/**` (React conventions, i18n + RTL)
- `.claude/rules/testing.md` → tests & `*.{test,spec}.*` (unit/integration/e2e, Playwright)

Reference material lives in `docs/`: [feature inventory](docs/feature-inventory.md), [architecture](docs/architecture.md).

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

## 3. Roles & The OTP Lock Box Flow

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

The canonical feature list lives in [`docs/feature-inventory.md`](docs/feature-inventory.md). If a ticket mentions a feature not in that list, flag it as scope-change before coding.

---

## 5. Architecture

Full detail (microservice seams, repo layout) lives in [`docs/architecture.md`](docs/architecture.md). The non-negotiables:

- **Pattern:** Microservices along **bookings / payments / notifications / fleet** seams. Don't split further until a real reason appears.
- **Style:** API-first. Mobile and web are independent consumers of the same REST APIs.
- **Tenancy:** White-label means **multi-tenant**. Every persisted record is scoped by `providerId`. Cross-tenant reads are a security bug (see §8).

---

## 6. Tech Stack

Locked unless a written ADR overrides it. Full per-layer notes: [`docs/architecture.md`](docs/architecture.md).

- **Mobile:** React Native + TypeScript (default; or Flutter — pick one, don't mix)
- **Web:** React.js + TypeScript (Vite, functional components)
- **Backend:** Node.js + Express + TypeScript (one language across the stack)
- **Database:** PostgreSQL (default) or MongoDB
- **Auth:** JWT — short-lived access + rotating refresh (hashed server-side)
- **Payments:** Stripe / PayPal / local gateway via adapter pattern
- **Realtime:** Socket.io · **SMS/OTP:** Twilio · **Push:** FCM
- **Storage:** S3 / Cloudinary · **Maps:** Google Maps
- **API:** REST, versioned `/api/v1/...` · **State:** Redux Toolkit / Context
- **VCS:** Git, trunk-based (§9) · **Hosting:** AWS / GCP / Azure, container-based

**TypeScript everywhere:** JS-only files are not accepted. New code is TS strict mode (`"strict": true`). Existing JS may be migrated incrementally — but never _added_.

---

## 7. Coding Standards (General)

Backend, frontend, and testing specifics load via `.claude/rules/` when you open matching files. These apply everywhere:

- **Formatter:** Prettier — runs on save and in pre-commit. Don't argue about style; let Prettier decide.
- **Linter:** ESLint with `@typescript-eslint` (backend, web, RN). No warnings in CI.
- **Naming:** `camelCase` for variables/functions, `PascalCase` for components/types, `SCREAMING_SNAKE` for env vars.
- **File size:** If a file passes ~400 lines, that's a smell — but don't split it just to hit a number.
- **Comments:** Default to none. Only add a comment when the _why_ is non-obvious (a hidden constraint, a workaround, an audited compliance rule). Never comment what the code already says.
- **Error handling:** Validate at boundaries (HTTP, queue, external API). Trust internal code. Don't wrap-rethrow for ceremony.
- **No magic numbers/strings** for domain concepts. Booking states, OTP states, rental plan types → enums in `shared-types`.

---

## 8. Security & Compliance

- **PCI:** Card data never enters our infrastructure. Gateway tokenization only.
- **Auth:** Bcrypt/Argon2 for passwords. JWT access tokens ≤ 15 min. Refresh tokens rotated on use, revocable.
- **Transport:** TLS everywhere. HSTS on web.
- **Secrets:** Never in code or `.env` committed to git. Use a secret manager (AWS Secrets Manager / GCP Secret Manager) in non-dev environments. `.env.example` is committed; real `.env` is not.
- **Logging:** No PII, no card data, no OTP plaintext, no JWTs in logs. Structured logs (JSON) with request ids.
- **Rate limiting:** On auth, OTP, and payment endpoints at minimum.
- **Tenant isolation:** Repository-layer guards enforce `providerId` scoping. Add a test per repo that proves cross-tenant reads fail.
- **Insurance & licensing documents:** Treat as sensitive; access-log every read.

---

## 9. Git, Branching & CI/CD

- **Branching:** Trunk-based. Feature branches off `main`, merged via PR.
- **Branch naming:** `feat/<scope>`, `fix/<scope>`, `chore/<scope>`. Example: `feat/otp-issuance`.
- **Commits:** Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, `refactor:`). The why goes in the body.
- **PRs:** Small, focused, with a "Test plan" checklist. Link the SOW feature it implements.
- **CI gates (must pass before merge):** typecheck, lint, unit tests, integration tests, build.
- **No `--no-verify`.** If a hook fails, fix the cause.
- **No force-push to `main`.** Ever.

---

## 10. Environment & Local Development

- `.env.example` documents every required variable.
- `docker-compose.yml` brings up Postgres, Redis (if used), and a localstack/Stripe mock for offline dev.
- Seed scripts create: one provider, two branches, a small fleet, one test customer.
- Local URLs and credentials are configured in `playwright.config.ts` / `.env`. Always confirm exact URL and credentials with the user before running tests against any deployed environment.

---

## 11. Definition of Done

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

## 12. Open Questions / Decisions To Make

Track these here as they're answered. Don't silently pick a side.

- [ ] Mobile framework: **React Native** (default) vs Flutter — confirm with client.
- [ ] Primary DB: **PostgreSQL** (default) vs MongoDB — confirm before schema work begins.
- [ ] Specific local payment gateway(s) required for the launch market.
- [ ] Lock box hardware vendor / API contract for OTP provisioning.
- [ ] SMS provider in the target region (Twilio vs local SMS gateway).
- [ ] Tax/VAT handling rules per provider locale.
- [ ] Data residency requirements (does data have to stay in a specific region?).

---

## 13. Working With Claude On This Project

- Before writing code that touches **bookings, payments, OTP, or auth**, propose a short plan and wait for confirmation.
- Before running tests against any web/mobile environment, **confirm the exact URL and credentials** with the user (per `/Users/sotsys046/CLAUDE.md`).
- Use the existing tools rather than reinventing: Read/Edit/Write/Grep/Glob over bash equivalents.
- Run Playwright in **headed mode** with an **HTML report** by default.
- Generate selectors via `playwright codegen` — do not guess.
- For bug reports going into MantisBT, confirm category/priority options against the actual instance before formatting.
- Never misreport test results.

---

_Last updated: 2026-06-13 — derived from SOW v1.0 (2025-08-07). Detailed standards split into `.claude/rules/` and `docs/`. Update this file in the same PR as any change that invalidates it._
