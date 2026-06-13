# Product Requirements Document — Space-O Car Rental Platform

**Status:** Refined 2026-06-13 — web-first phased sequencing added (§11), ratings requirement added (§6.17); product surface otherwise unchanged. Originally drafted 2026-05-30.
**Author:** Claude (Opus 4.8) in collaboration with the project owner
**Audience:** Layered — Part I for client/stakeholder (Nael Mattar) sign-off; Parts II–III for the engineering team
**Reference docs:** `CLAUDE.md` (project guide, source of truth for features & architecture), `memory.md`, SOW v1.0 (`Space-O_Car_Rental_Platform_Key_Features_(SOW)_Information_07-08-2025.docx 1.pdf`, 2025-08-07), and the approved auth-substrate design (`docs/superpowers/specs/2026-05-30-substrate-auth-slice-design.md`).

> This PRD describes _what_ the product must do and _for whom_. The _how_ (architecture, tech stack, data model, coding standards) lives in `CLAUDE.md` and is referenced — not duplicated — here. Where this PRD and `CLAUDE.md` ever disagree, `CLAUDE.md` wins and this file must be corrected in the same change.

---

# Part I — Business-Facing Summary

## 1. Overview

The Space-O Car Rental Platform is a **white-label, OTP-driven car rental solution**. It has two surfaces:

- a **customer mobile app** for browsing, booking, paying, and picking up/returning vehicles, and
- a **service-provider web dashboard** for managing fleet, pricing, bookings, OTPs, and reporting.

It is **white-label and multi-tenant**: each service provider gets their own branded build/tenant, and every persisted record is scoped to a `providerId`. One provider can never see or touch another provider's data.

The product ships **bilingual** — English (`en`) and Arabic (`ar`) — with full **right-to-left (RTL)** support. RTL is a launch requirement on every user-facing screen, not a later enhancement.

## 2. Problem & Differentiator

Traditional car rental requires a staffed counter and a physical key handover at pickup. That constrains operating hours, adds labor cost, and creates friction for the customer.

**The core differentiator is keyless, OTP-based vehicle handover via a lock box.** A customer who has paid receives a single-use, time-bound OTP, enters it at the vehicle's lock box, and the keys are released — no counter, no staff, no physical key exchange. This is the product's central value proposition and its most critical path. Everything else (browse, book, pay, report) exists to support a safe, auditable OTP handover.

## 3. Scope Boundaries

To keep the product focused, the following are explicitly **out of scope**. A request that crosses any of these lines is a scope change and must be confirmed before building:

- **Not** a marketplace/aggregator across multiple rental providers.
- **Not** a peer-to-peer (P2P) car-sharing platform.
- **Not** a ride-hailing or chauffeur service.
- **Not** a consumer admin app — service providers use **web only**; customers use **mobile only**.

## 4. Personas

The platform has **exactly two roles**. No third "admin" persona exists unless the SOW is formally amended.

### 4.1 Customer (mobile app only)

An end user who rents a vehicle. Journey:
`Download app → Register → Browse vehicles → Pick dates & locations → Customize booking → Checkout → Pay → Receive OTP → Pick up via OTP → Return vehicle → Optional rating.`

### 4.2 Service Provider (web dashboard only)

The rental business operating its fleet on the platform (and its staff sub-accounts). Journey:
`Login → Manage fleet catalog → Set pricing & availability → Process bookings → Generate OTPs → Track rentals → Handle support → Run reports.`
Staff sub-accounts with roles/permissions fall under this persona; they are not a separate role.

## 5. The Critical Rental Loop

The end-to-end happy path the whole product is built to serve:

1. Customer browses and selects a vehicle, dates, and pickup/drop-off branch.
2. Customer checks out (extras + summary) and pays (card via gateway **or** cash-on-delivery).
3. On successful payment, the booking becomes `CONFIRMED`.
4. The system (or provider) generates a single-use OTP tied to `bookingId`, `vehicleId`, `lockBoxId`, `validFrom`, `validUntil`.
5. The OTP is delivered via **both** push and SMS shortly before pickup time.
6. Customer enters the OTP at the lock box → keys released → digital contract signed → booking becomes `IN_PROGRESS`.
7. On return, the provider inspects the vehicle → booking becomes `COMPLETED` → receipt issued.
8. Customer may optionally rate the rental.

Booking lifecycle: `PENDING → CONFIRMED → IN_PROGRESS → COMPLETED | CANCELLED`.

### OTP hard rules (non-negotiable)

- OTPs are **single-use** and **time-bound**. Never reused, never extended by reuse.
- OTP issuance is **idempotent per booking** — retries must not create multiple valid OTPs.
- OTP codes are stored **hashed** (HMAC-SHA256 with a server-side pepper) and **never logged in plaintext**.
- Every OTP event (`issued`, `delivered`, `consumed`, `expired`, `regenerated`) is **auditable**.

---

# Part II — Detailed Requirements (persona-grouped)

Each requirement below is phrased as testable "must" statements so engineering and QA can derive acceptance criteria directly. Feature names map 1:1 to `CLAUDE.md §4`. Per `CLAUDE.md §12`, every user-visible flow needs positive **and** negative test coverage.

## 6. Customer Requirements (mobile)

### 6.1 Registration & Authentication

- The app must support registration/login via Google, Apple, Facebook, phone (OTP), and email/password.
- Email/password is the V1 baseline (already specced in the auth slice); social and phone-OTP are additive auth methods.
- Sessions must use JWT (short-lived access + rotating refresh). A revoked/expired token must be rejected.

### 6.2 Vehicle Browse & Search

- Customers must be able to browse and search vehicles with filters for **price, type, transmission, fuel, and availability**.
- Results must respect the customer's selected dates/locations (an unavailable vehicle for the chosen window must not appear bookable).
- Lists that can grow must be paginated (cursor-based, per `CLAUDE.md §8`).

### 6.3 Vehicle Details & Specifications

- Each vehicle must show make, model, year, transmission, fuel, images, specs, and applicable pricing.

### 6.4 Booking Customization

- Customers must select rental dates, pickup and drop-off locations, and scheduling for a booking.
- Invalid windows (drop-off before pickup, dates in the past, below the provider's minimum rental period) must be rejected with a clear message.

### 6.5 Flexible Rental Plans

- The app must support daily, weekly, monthly, and long-term rental plans, with pricing reflecting the selected plan.

### 6.6 Pickup & Drop-off Options

- Customers must choose from the provider's branches (multi-branch) with map support for locating them.

### 6.7 Streamlined Checkout

- Checkout must present optional extras and an itemized summary (vehicle, plan, extras, taxes/fees, total) before payment.
- All money must be shown in minor units internally and formatted per locale/currency for display.

### 6.8 Payment Processing

- The app must support card payments via a gateway and **cash-on-delivery** as a first-class method.
- Card data must **never** touch our systems — tokenization via the gateway only.
- Cash-on-delivery bookings proceed without an upfront charge; the provider marks payment received at pickup.
- Side-effecting payment requests must accept an `Idempotency-Key` (per `CLAUDE.md §7.2`).

### 6.9 OTP-Based Vehicle Access

- After payment, the customer must receive a single-use, time-bound OTP (push + SMS) before pickup.
- Entering a valid OTP at the lock box releases the keys and prompts the digital contract signature; the booking moves to `IN_PROGRESS`.
- An expired, already-consumed, or wrong OTP must be rejected and the event audited. (See §8.1 for the full cross-cutting flow.)

### 6.10 Real-Time Booking Tracking

- Customers must see live booking status updates (confirmation, OTP issuance, status changes) via push/WebSocket.

### 6.11 Rental History Management

- Customers must view past rentals, re-book a prior vehicle, and access receipts.

### 6.12 Loyalty & Rewards Program

- The app must support a provider-specific loyalty/rewards program (configured per tenant).

### 6.13 Address Management

- Customers must save and reuse pickup/drop-off addresses.

### 6.14 Notification System

- Push notifications must cover booking confirmation, OTP delivery, availability, payment, and promotions. (See §8.4.)

### 6.15 Digital Documentation

- Customers must access contracts, rental agreements, and receipts as digital documents.

### 6.16 Emergency Support

- The app must provide emergency contact and during-rental support access.

### 6.17 Ratings & Reviews

- After a booking reaches `COMPLETED`, the customer must be able to optionally rate the rental (score + comment), per the critical-loop step 8 and the `Rating` core entity.
- A rating must be tied to a completed booking; a customer must not rate a booking that is not theirs or not completed.
- Ratings must be viewable by the provider (see §7.10 / §7.14) within their own tenant only.

## 7. Service Provider Requirements (web)

### 7.1 Admin Authentication & Dashboard

- Providers must log in to a dashboard showing KPIs: bookings, fleet status, and revenue.
- Staff sub-accounts must authenticate with role/permission scoping.

### 7.2 Fleet Catalog Management

- Providers must perform full CRUD on vehicles: images, specs, pricing, availability, and maintenance status.

### 7.3 Vehicle Category Management

- Providers must manage categories (economy, luxury, SUV, etc.) used for browse/filtering.

### 7.4 Real-Time Booking Processing

- Providers must accept/reject incoming bookings, set prep time, and move bookings through the workflow.
- Status changes must propagate to the customer in real time.

### 7.5 Booking Management System

- Providers must manage the full booking lifecycle (status, communications, history) for every booking.

### 7.6 OTP Management System

- Providers must issue, track, and audit OTPs for pickup and return. (See §8.1.)
- OTP issuance must be idempotent per booking and fully auditable.

### 7.7 Branch & Location Management

- Providers must manage multiple branches, including hours and service zones.

### 7.8 Pricing & Revenue Management

- Providers must configure base/dynamic pricing, seasonal rates, promotions, and discount codes.

### 7.9 Fleet Maintenance Tracking

- Providers must schedule maintenance, record history, log inspections, and track vehicle condition.
- A vehicle under maintenance must not be bookable for affected windows.

### 7.10 Customer Account Management

- Providers must view and manage customer accounts within their own tenant only.

### 7.11 Business Settings Configuration

- Providers must configure hours, service areas, minimum rental period, cancellation policy, and T&C.

### 7.12 Payment & Financial Management

- Providers must view transactions, process refunds via the gateway, and access financial records.
- Refunds must go through the gateway API; the ledger is never edited directly.

### 7.13 Marketing & Promotions

- Providers must manage discount codes, campaigns, loyalty, push, and email marketing.

### 7.14 Analytics & Reporting

- Providers must access reports on revenue, fleet utilization, customer insights, and popular vehicles.

### 7.15 Customer Support Management

- Providers must manage support tickets, complaints, and communication logs.

### 7.16 Platform Configuration

- Providers must configure system settings, branding (white-label), and notification preferences.

### 7.17 Insurance & Documentation

- Providers must manage policies, registrations, permits, and compliance documents.
- These documents are sensitive: every read must be access-logged (per `CLAUDE.md §13`).

### 7.18 Staff Management

- Providers must manage sub-accounts with roles, permissions, and activity logs.

## 8. Cross-Cutting Requirements (span both personas)

### 8.1 OTP Lock Box Flow

The single most critical flow; touches customer, provider, payments, notifications, and the lock box hardware.

- OTP is generated only after a booking reaches `CONFIRMED` (paid, or cash-on-delivery confirmed).
- The OTP is bound to `bookingId`, `vehicleId`, `lockBoxId`, `validFrom`, `validUntil`.
- Delivery uses **both** push (FCM) and SMS (Twilio) for redundancy; delivery status is logged, the code is not.
- Consumption is single-use; a second attempt with the same code must fail and be audited.
- Issuance is idempotent per booking; retries return the same valid OTP, never a second one.
- All OTP lifecycle events are auditable: `issued`, `delivered`, `consumed`, `expired`, `regenerated`.
- Codes are stored hashed (HMAC-SHA256 + server pepper); never stored or logged in plaintext.
- **Dependency:** the lock box hardware vendor and its provisioning API are an open decision (§10). The OTP service must be built against an adapter interface so the vendor can be swapped without touching booking logic.

### 8.2 Multi-Tenancy

- Every persisted record must be scoped by `providerId`.
- Provider-side `providerId` must be derived from the JWT, never trusted from the request body.
- A cross-tenant read or write is a security bug. Each repository must have a test proving cross-tenant access fails (per `CLAUDE.md §13`).

### 8.3 Internationalization & RTL

- All user-facing strings must go through the i18n layer (`i18next`); no hard-coded English in UI.
- Every screen must work correctly in both LTR (English) and RTL (Arabic).
- Dates, numbers, pluralization, and currency must be localized via ICU MessageFormat / `Intl`, not string concatenation.
- At least one full customer flow must have RTL Arabic e2e coverage (per `memory.md` critical paths).

### 8.4 Notifications

- Three channels: push (FCM), SMS (Twilio), email — driven by a single outbound notification service.
- Other services emit events; the notification service decides which channels fire.
- Templates are localized (en + ar). OTP content is delivered via push + SMS but never logged.

### 8.5 Security & PII

- Card data never enters our infrastructure (gateway tokenization only) — PCI scope minimized.
- License numbers and license images are PII: encrypted at rest, access-logged.
- Passwords hashed (argon2/bcrypt). Access tokens ≤ 15 min; refresh tokens rotated and revocable.
- No PII, card data, OTP plaintext, or JWTs in logs.
- Rate limiting on auth, OTP, and payment endpoints at minimum.

### 8.6 Payments (platform-wide)

- Gateway integration via an adapter pattern (`Stripe`/`PayPal`/local) — never call gateway SDKs from controllers.
- Webhook handlers are idempotent (dedupe on the gateway event id).
- Gateway events reconcile against `Payment` records nightly.
- Cash-on-delivery is first-class (booking proceeds without a charge; provider marks received at pickup).

---

# Part III — Constraints & Open Items

## 9. Non-Functional & Platform Constraints

These are locked by `CLAUDE.md §5–8` and reproduced here so the PRD is self-contained for reviewers:

- **Architecture:** API-first microservices split along bookings / payments / notifications / fleet seams; monorepo layout (`/apps`, `/services`, `/packages`, `/infra`).
- **Realtime:** Socket.io for booking status, OTP delivery confirmation, and availability changes.
- **API:** REST, versioned under `/api/v1/`. Breaking changes get a new version; v1 contracts are never mutated.
- **Auth transport:** `Authorization: Bearer <jwt>` on all non-public endpoints.
- **Response shape:** `{ data }` on success, `{ error: { code, message, details? } }` on failure, with meaningful HTTP status codes.
- **Idempotency:** any non-GET endpoint with side effects (payment, OTP, booking) accepts an `Idempotency-Key`.
- **Money:** integer minor units + ISO 4217 `currency`. Never floats.
- **Timestamps:** ISO 8601 UTC strings. Never raw epoch ints across the wire.
- **Pagination:** cursor-based for growing lists; default limit 20, max 100.
- **Tech stack (locked unless an ADR overrides):** React Native + TS (mobile), React + TS/Vite (web), Node + Express + TS (backend), PostgreSQL (default), JWT auth, Socket.io, Twilio (SMS), FCM (push), S3/Cloudinary (files), Google Maps. TypeScript strict everywhere; no new JS files.
- **Testing:** unit + integration (real Postgres, never mocked) + e2e (Playwright headed + HTML report for web; Appium on a physical device for mobile). Selectors generated via `playwright codegen`, never guessed.

## 10. Open Decisions (pending — block dependent work)

Tracked in `CLAUDE.md §18` and `memory.md`. Each must be resolved before the work that depends on it begins; none block the already-specced auth substrate slice.

| #   | Decision                                        | Default / Status                                    | Blocks                                                 |
| --- | ----------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------ |
| 1   | Mobile framework: React Native vs Flutter       | Default **React Native + TS** (confirm with client) | `apps/mobile` work                                     |
| 2   | Primary DB: PostgreSQL vs MongoDB               | Default **PostgreSQL** (confirm before schema work) | Per-service schema design                              |
| 3   | Local payment gateway(s) for launch market      | Undecided                                           | Payments service launch config                         |
| 4   | Lock box hardware vendor + OTP provisioning API | Undecided                                           | OTP service adapter (build behind interface meanwhile) |
| 5   | SMS provider in target region: Twilio vs local  | Default **Twilio**                                  | Notifications SMS channel                              |
| 6   | Tax/VAT handling rules per provider locale      | Undecided                                           | Checkout pricing, receipts                             |
| 7   | Data residency requirements                     | Undecided                                           | Hosting region, infra                                  |

## 11. Release Sequencing — Web-First, Critical-Loop-First

Delivery is **sliced** vertically, not big-bang. The agreed strategy is **critical-loop-first with a web-first surface order**: stand up the keyless OTP rental loop end-to-end on the **backend services + provider web dashboard first**, then deepen provider features, and build the **customer React Native mobile app last**. Rationale: the OTP handover is the differentiator (§2, §8.1) and everything supports it; proving the loop on web + APIs first de-risks it without the up-front cost of the mobile app. Customer-facing loop steps (browse, book, pay, OTP entry) are exercised via API/integration tests until the mobile phases build their UI.

This PRD defines the full product surface; the **full phased roadmap (every requirement mapped to a phase) lives in `docs/superpowers/plans/2026-06-13-whole-project-phased-roadmap.md`**. Each phase gets its own spec → plan → implementation cycle at kickoff; phase numbers are sequence, not a schedule.

**Phase map (high level):**

- **Phase 0 — Substrate + Auth** ✅ done (merged): monorepo, shared types, Postgres, `auth` service. See `docs/superpowers/specs/2026-05-30-substrate-auth-slice-design.md`.
- **Phase 1 — Web Auth UI** 🔜 finishing: provider login/register in `apps/web` (Playwright e2e is the last task).
- **Phases 2–6 — Critical loop (backend + provider web):** fleet catalog → booking → payments → OTP lock box → notifications/realtime.
- **Phases 7–11 — Provider dashboard depth:** pricing & promotions → maintenance & insurance → ops/staff/settings/branding → analytics & reporting → support.
- **Phases 12–16 — Customer mobile app (React Native):** foundation + auth → browse/search/details → booking/checkout/payment → OTP pickup/return + contract → tracking/history/loyalty/address/docs/support/ratings.
- **Hardening phases (interleaved as needed):** social + phone-OTP auth, CI/CD, rate limiting, observability, infra/secrets/hosting.

Each slice's exact scope is decided at its own brainstorming/planning step — not here.

---

_This PRD is derived from SOW v1.0 (2025-08-07) and `CLAUDE.md`. Update it in the same change as anything that invalidates it._
