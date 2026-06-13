# Space-O Car Rental Platform — Whole-Project Plan

> Single entry-point plan for the entire product. Sources of truth: the PRD (`docs/superpowers/specs/2026-05-30-car-rental-platform-prd.md`) for **what** to build, and `CLAUDE.md` for **how**. Detailed, bite-sized TDD plans for individual phases live in `docs/superpowers/plans/`. This file is the program-level map; each phase gets its own design spec + detailed plan at kickoff (as Phases 0 and 1 did).

**Goal:** Deliver the white-label, OTP-driven car rental platform — a customer mobile app + a service-provider web dashboard — by shipping working, testable vertical slices.

**Sequencing strategy:** **Critical-loop-first, web-first.** Build the keyless OTP rental loop end-to-end on the **backend services + provider web dashboard first** (Phases 2–6), then deepen provider features (Phases 7–11), then build the **customer React Native mobile app** (Phases 12–16). Hardening phases interleave as needed.

**Why this order:** The OTP handover is the differentiator (PRD §2, §8.1) and everything supports it. Proving the loop on web + APIs first de-risks it without the up-front cost of the mobile app. Customer-facing loop steps are exercised via API/integration tests until the mobile phases build their UI.

**Inherited by every phase (CLAUDE.md + PRD §8/§9):** multi-tenant `providerId` scoping derived from the JWT (never the body) with a cross-tenant-denial test per repo; TypeScript strict; `{ data } | { error }` responses with meaningful HTTP codes; cursor pagination on growing lists; money in integer minor units + ISO-4217; ISO-8601 UTC timestamps; `Idempotency-Key` on side-effecting endpoints; unit + integration (real Postgres, never mocked) + e2e tests with **positive and negative** paths; en/ar + RTL on every user-facing screen.

---

## Status at a glance

| Phase | Name                                                          | Surface       | Status                                            | Detailed plan                                 |
| ----- | ------------------------------------------------------------- | ------------- | ------------------------------------------------- | --------------------------------------------- |
| 0     | Substrate + Auth                                              | backend       | ✅ Done (merged)                                  | `…/plans/2026-05-30-substrate-auth-slice.md`  |
| 1     | Web Auth UI                                                   | web           | 🔜 Finishing (Task 12 e2e)                        | `…/plans/2026-06-12-web-auth-ui-slice.md`     |
| 2     | Fleet Catalog                                                 | backend + web | ⬜ Plan ready                                     | `…/plans/2026-06-13-phase-2-fleet-catalog.md` |
| 3     | Booking Core + Pricing baseline                               | backend + web | ⬜ Plan ready                                     | `…/plans/2026-06-13-phase-3-booking-core.md`  |
| 4     | Payments                                                      | backend + web | ⬜ Plan at kickoff                                | —                                             |
| 5     | OTP Lock Box ★                                                | backend + web | ⬜ Plan at kickoff                                | —                                             |
| 6     | Notifications + Realtime                                      | backend + web | ⬜ Plan at kickoff — **loop demoable**            | —                                             |
| 7     | Pricing depth + Marketing/Promotions                          | backend + web | ⬜ Plan at kickoff                                | —                                             |
| 8     | Fleet Maintenance + Insurance/Docs                            | backend + web | ⬜ Plan at kickoff                                | —                                             |
| 9     | Provider Ops (staff, settings, branding, customers)           | backend + web | ⬜ Plan at kickoff                                | —                                             |
| 10    | Analytics & Reporting + KPIs                                  | backend + web | ⬜ Plan at kickoff                                | —                                             |
| 11    | Customer Support Management                                   | backend + web | ⬜ Plan at kickoff — **web feature-complete**     | —                                             |
| 12    | Mobile Foundation + Auth                                      | mobile        | ⬜ Plan at kickoff                                | —                                             |
| 13    | Mobile Browse / Search / Details                              | mobile        | ⬜ Plan at kickoff                                | —                                             |
| 14    | Mobile Booking / Checkout / Payment                           | mobile        | ⬜ Plan at kickoff                                | —                                             |
| 15    | Mobile OTP Pickup/Return + Docs                               | mobile        | ⬜ Plan at kickoff                                | —                                             |
| 16    | Mobile Tracking / History / Loyalty / Ratings                 | mobile        | ⬜ Plan at kickoff — **product feature-complete** | —                                             |
| H1–H5 | Hardening (auth ext, CI/CD, rate-limit, observability, infra) | cross         | ⬜ Interleaved                                    | —                                             |

Service ports: auth `4000`, fleet `4001`, bookings `4002` (subsequent services continue from `4003`). Web dev server `5173`.

---

## Phase 0 — Substrate + Auth ✅ DONE

**Goal:** Runnable monorepo + `auth` service with tenant scoping and JWTs.
**Delivered:** monorepo (`/apps /services /packages /infra`), `@car-rental/shared-types`, Postgres, `services/auth` (register/login/refresh/logout/me, argon2, JWT access+refresh), 19 tests green; merged to `main`.
**PRD:** 6.1 (email/pw), 8.2 (tenant scoping), 8.5 (passwords/JWT, partial). **Entities:** Provider, Customer, StaffUser.

## Phase 1 — Web Auth UI 🔜 FINISHING

**Goal:** Provider login/register on the web dashboard; session persists; en/ar + RTL.
**Surface:** `apps/web`. **Remaining:** Task 12 — Playwright e2e (login ±, register ±, logout, reload-stays-signed-in, one Arabic RTL).
**PRD:** 7.1 (auth portion), 8.3 (i18n/RTL foundation).

## Phase 2 — Fleet Catalog (backend + web) — _plan ready_

**Goal:** Provider builds its bookable catalog: categories, branches, vehicles + availability.
**New:** `services/fleet`, shared `@car-rental/service-auth` (JWT verify + `requireAuth`). **Entities:** Vehicle, VehicleCategory, Branch.
**PRD:** 7.2, 7.3, 7.7; backs 6.2/6.3/6.6.
**Exit:** provider CRUDs fleet/categories/branches tenant-scoped; availability queryable; cross-tenant denial test; unit+integration+e2e.
**Open decision resolved:** #2 DB → PostgreSQL.

## Phase 3 — Booking Core + Pricing baseline (backend + web) — _plan ready_

**Goal:** Bookings created against a vehicle/window/plan, priced, and moved through their lifecycle.
**New:** `services/bookings` (+ pure pricing module). **Entities:** Booking, PricingRule.
**PRD:** 6.4, 6.5, 7.4, 7.5; base of 7.8; backs 6.7.
**Exit:** lifecycle (`PENDING→CONFIRMED→IN_PROGRESS→COMPLETED|CANCELLED`) enforced; no double-booking; pricing correct per plan; idempotent create; negative + tenant tests.
**Open decision:** #6 Tax/VAT stubbed (finalized Phase 4).

## Phase 4 — Payments (backend + web)

**Goal:** A booking is paid (card or cash-on-delivery) → `CONFIRMED`; providers manage transactions and refunds.
**New:** `services/payments` (`PaymentGateway` adapter: Stripe/PayPal/local + COD). **Entity:** Payment.
**PRD:** 6.8, 7.12, 8.6; completes 6.7.
**Key:** tokenized cards (card data never in our DB); COD first-class; `Idempotency-Key` on charge; idempotent webhooks (dedupe on gateway event id); nightly reconcile; refunds via gateway API only; on success → booking `CONFIRMED`.
**Exit:** sandbox card + COD reach `CONFIRMED`; refund round-trips; webhook replay idempotent; no card data persisted; negative tests (declined, duplicate webhook).
**Open decisions:** #3 gateway, #6 Tax/VAT finalize.

## Phase 5 — OTP Lock Box (backend + web) ★ DIFFERENTIATOR

**Goal:** A confirmed booking yields a single-use, time-bound, auditable OTP that releases the lock box and signs the contract.
**New:** `services/otp` (lock-box vendor **adapter interface**). **Entity:** Otp (code hashed HMAC-SHA256 + pepper).
**PRD:** 6.9, 7.6, 8.1; partial 6.15.
**Key:** issue only when `CONFIRMED`; **idempotent per booking**; consume single-use + time-bound → `IN_PROGRESS` + contract; expired/used/wrong rejected; audit every event (`issued/delivered/consumed/expired/regenerated`); never store/log plaintext.
**Exit:** idempotent issuance; single-use enforced + audited; hashing verified; full audit; negative + tenant tests.
**Open decision:** #4 lock box vendor (build behind adapter).

## Phase 6 — Notifications + Realtime (backend + web)

**Goal:** Events reach the right channels; OTP delivered redundantly; provider sees live status. **★ Critical loop demoable end-to-end.**
**New:** `services/notifications` (push/FCM, SMS/Twilio, email) + Socket.io realtime.
**PRD:** 6.14, 8.4, 6.10 (provider side), 7.4 realtime.
**Key:** one event-driven outbound service; localized templates (en+ar); OTP via push **and** SMS (status logged, code never); live booking status to provider web.
**Exit:** events fire correct channels; OTP delivered both channels; provider live updates; tests.
**Open decision:** #5 SMS provider.

## Phase 7 — Pricing & Revenue Depth + Marketing/Promotions (backend + web)

**Goal:** Dynamic pricing and promotions.
**PRD:** 7.8 (full: dynamic + seasonal), 7.13, 6.12 (loyalty config).
**Key:** dynamic/seasonal rates; discount codes applied at checkout; campaigns; per-tenant loyalty config; push/email marketing.
**Exit:** seasonal/dynamic rates + discount codes apply; campaigns send; loyalty configured; tests incl. expired/invalid codes.

## Phase 8 — Fleet Maintenance + Insurance & Documentation (backend + web)

**Goal:** Track maintenance/condition; manage sensitive compliance docs.
**PRD:** 7.9, 7.17; partial 6.15. **Entity:** MaintenanceRecord.
**Key:** maintenance scheduling/history/inspections/condition; **vehicle under maintenance not bookable** for affected windows (feeds Phase 2 availability); insurance/registration/permit/compliance docs with **access-logging on every read**.
**Exit:** maintenance blocks windows; condition tracked; sensitive-doc reads access-logged; tests.

## Phase 9 — Provider Ops: Staff, Settings, Branding, Customers (backend + web)

**Goal:** Full provider operational controls + white-label branding.
**PRD:** 7.18, 7.11, 7.16, 7.10.
**Key:** staff sub-accounts (roles/permissions/activity logs, RBAC server-side); business settings (hours, service areas, min rental period, cancellation policy, T&C) that **drive booking rules**; platform config + per-tenant branding + notification prefs; customer account management **within own tenant only**.
**Exit:** RBAC enforced; settings change booking behavior; branding per tenant; customer mgmt tenant-scoped; permission-denied + cross-tenant tests.

## Phase 10 — Analytics & Reporting + Dashboard KPIs (backend + web)

**Goal:** Providers see revenue, utilization, insights.
**New:** `services/reporting`. **PRD:** 7.14, 7.1 (KPIs).
**Key:** aggregations for revenue, fleet utilization, customer insights, popular vehicles; dashboard KPIs; tenant-scoped.
**Exit:** reports + KPI cards with correct tenant-scoped numbers; aggregation tests.

## Phase 11 — Customer Support Management (backend + web)

**Goal:** Providers handle support tickets/complaints. **★ Provider web dashboard feature-complete.**
**PRD:** 7.15; provider side of 6.16.
**Key:** ticket lifecycle, complaints, communication logs.
**Exit:** create→resolve, complaint handling, comms logs; tests.

## Phase 12 — Mobile Foundation + Auth (React Native)

**Goal:** Customer installs the app and authenticates; i18n/RTL on device.
**New:** `apps/mobile` (RN + TS). **PRD:** 6.1 (mobile), 8.3.
**Key:** RN scaffold, navigation, shared `apiClient`, i18n (en/ar) + RTL, email/password auth; Appium e2e on a physical device.
**Exit:** register/login on device; session persists; RTL correct; Appium e2e; tests.
**Open decision:** #1 RN vs Flutter — confirm before scaffolding (default RN).

## Phase 13 — Mobile Browse, Search & Details

**Goal:** Customers find vehicles.
**PRD:** 6.2, 6.3, 6.6.
**Key:** filters (price/type/transmission/fuel/availability) respecting dates/locations; unavailable not bookable; details (specs + pricing); branch picker with Google Maps.
**Exit:** filters work; availability respected; details + map render; tests incl. RTL.

## Phase 14 — Mobile Booking, Checkout & Payment

**Goal:** Customers book and pay on device.
**PRD:** 6.4, 6.5, 6.7, 6.8, 6.13.
**Key:** date/location/scheduling; plan selection; checkout summary (localized currency); card (tokenized) + cash-on-delivery; saved addresses.
**Exit:** end-to-end booking→payment on device; invalid windows rejected; COD + card; negative tests.

## Phase 15 — Mobile OTP Pickup/Return + Digital Documentation

**Goal:** The keyless handover on the customer's device.
**PRD:** 6.9 (customer side), 6.15.
**Key:** receive OTP (push+SMS); OTP-entry/lock-box flow; contract signature → `IN_PROGRESS`; return flow; contracts/agreements/receipts.
**Exit:** valid OTP pickup → `IN_PROGRESS`; expired/used rejected; contract signed; receipts; **full RTL Arabic e2e of a complete customer flow**; tests.

## Phase 16 — Mobile Tracking, History, Loyalty, Notifications, Support, Ratings

**Goal:** Round out the customer app. **★ Full product feature-complete.**
**PRD:** 6.10, 6.11, 6.12, 6.14, 6.16, 6.17. **Entity:** Rating.
**Key:** live tracking (push/WebSocket); history + re-book + receipts; loyalty display; push notifications; emergency support; optional rating (score+comment) **after `COMPLETED`**, tied to own booking.
**Exit:** tracking live; history + rebook; loyalty; push; support; rating gated to own completed bookings; negative tests.

## Hardening phases (interleaved — schedule at planning)

- **H1 — Auth extensions:** social (Google/Apple/Facebook) + phone-OTP login. Completes PRD 6.1.
- **H2 — CI/CD pipeline:** typecheck / lint / unit / integration / e2e / build gates; no `--no-verify`; no force-push to `main` (CLAUDE.md §9).
- **H3 — Rate limiting:** auth, OTP, payment endpoints (PRD §8.5).
- **H4 — Observability:** structured JSON logs + request ids + metrics; no PII/card/OTP/JWT in logs.
- **H5 — Infra:** complete `docker-compose`, secret manager, hosting/region (open decision #7 data residency).

---

## Requirements coverage matrix (nothing missed)

**Customer (PRD §6):**

| Req  | Title                            | Phase                                        |
| ---- | -------------------------------- | -------------------------------------------- |
| 6.1  | Registration & Authentication    | 0 (email/pw), 12 (mobile), H1 (social/phone) |
| 6.2  | Vehicle Browse & Search          | 2 (API), 13 (UI)                             |
| 6.3  | Vehicle Details & Specifications | 2 (API), 13 (UI)                             |
| 6.4  | Booking Customization            | 3 (API), 14 (UI)                             |
| 6.5  | Flexible Rental Plans            | 3, 14                                        |
| 6.6  | Pickup & Drop-off Options        | 2 (branches), 13 (map)                       |
| 6.7  | Streamlined Checkout             | 3 (calc), 14 (UI)                            |
| 6.8  | Payment Processing               | 4 (backend), 14 (UI)                         |
| 6.9  | OTP-Based Vehicle Access         | 5 (backend), 15 (UI)                         |
| 6.10 | Real-Time Booking Tracking       | 6 (realtime), 16 (mobile)                    |
| 6.11 | Rental History Management        | 16                                           |
| 6.12 | Loyalty & Rewards                | 7 (config), 16 (customer)                    |
| 6.13 | Address Management               | 14                                           |
| 6.14 | Notification System              | 6 (service), 16 (customer push)              |
| 6.15 | Digital Documentation            | 5 (contract), 8 (storage), 15 (mobile)       |
| 6.16 | Emergency Support                | 11 (provider), 16 (customer)                 |
| 6.17 | Ratings & Reviews                | 16 (entity Rating)                           |

**Service Provider (PRD §7):**

| Req  | Title                             | Phase                          |
| ---- | --------------------------------- | ------------------------------ |
| 7.1  | Admin Authentication & Dashboard  | 1 (auth), 10 (KPIs)            |
| 7.2  | Fleet Catalog Management          | 2                              |
| 7.3  | Vehicle Category Management       | 2                              |
| 7.4  | Real-Time Booking Processing      | 3, 6 (realtime)                |
| 7.5  | Booking Management System         | 3                              |
| 7.6  | OTP Management System             | 5                              |
| 7.7  | Branch & Location Management      | 2                              |
| 7.8  | Pricing & Revenue Management      | 3 (base), 7 (dynamic/seasonal) |
| 7.9  | Fleet Maintenance Tracking        | 8                              |
| 7.10 | Customer Account Management       | 9                              |
| 7.11 | Business Settings Configuration   | 9                              |
| 7.12 | Payment & Financial Management    | 4                              |
| 7.13 | Marketing & Promotions            | 7                              |
| 7.14 | Analytics & Reporting             | 10                             |
| 7.15 | Customer Support Management       | 11                             |
| 7.16 | Platform Configuration (branding) | 9                              |
| 7.17 | Insurance & Documentation         | 8                              |
| 7.18 | Staff Management                  | 9                              |

**Cross-cutting (PRD §8):** 8.1 OTP → 5 · 8.2 Multi-tenancy → every phase · 8.3 i18n/RTL → 1, 12, 15 + every UI phase · 8.4 Notifications → 6 · 8.5 Security & PII → 0/4/5 + H3/H4 · 8.6 Payments → 4.

**Core entities (CLAUDE.md §9):** Provider→0 · Branch→2 · VehicleCategory→2 · Vehicle→2 · PricingRule→3 · Customer→0/9 · Booking→3 · Payment→4 · Otp→5 · MaintenanceRecord→8 · Rating→16 · StaffUser→0/9.

**Open decisions (PRD §10) gated:** #1 RN/Flutter → 12 · #2 DB → 2 · #3 gateway → 4 · #4 lock box vendor → 5 (adapter) · #5 SMS → 6 · #6 Tax/VAT → 3/4 · #7 data residency → H5.

---

## How to use this plan

1. **Finish the phase in progress** (Phase 1 → Task 12 e2e).
2. **Execute the next ready phase** task-by-task from its detailed plan (Phase 2 → `…/plans/2026-06-13-phase-2-fleet-catalog.md`), using the `superpowers:executing-plans` or `subagent-driven-development` skill.
3. **Before a phase with no detailed plan yet** (4+), brainstorm a short design spec, then write its bite-sized plan with `superpowers:writing-plans`, then execute.

_Created 2026-06-13. Derived from the PRD (refined 2026-06-13) and `CLAUDE.md`. Mirrors `docs/superpowers/plans/2026-06-13-whole-project-phased-roadmap.md`; keep the two in sync, or treat this root `plan.md` as the canonical map and the dated file as its archived copy._
