# Whole-Project Phased Roadmap — Space-O Car Rental Platform

> **For agentic workers:** This is a **program roadmap**, not a task-by-task implementation plan. It decomposes the full product (PRD `docs/superpowers/specs/2026-05-30-car-rental-platform-prd.md`) into sequenced phases. **Each phase gets its own design spec → detailed `writing-plans` plan → implementation cycle at kickoff** (like Phase 0 and Phase 1 already did). Do not implement a phase directly from this file — write its bite-sized plan first.

**Goal:** Deliver the white-label, OTP-driven car rental platform by shipping working, testable vertical slices.

**Sequencing strategy:** **Critical-loop-first, web-first.** Build the keyless OTP rental loop end-to-end on the **backend services + provider web dashboard first** (Phases 2–6), then deepen provider features (Phases 7–11), then build the **customer React Native mobile app** (Phases 12–16). Hardening phases interleave as needed.

**Why this order:** The OTP handover is the differentiator (PRD §2, §8.1) and everything supports it. Proving the loop on web + APIs first de-risks it without the up-front cost of the mobile app. Customer-facing loop steps are exercised via API/integration tests until the mobile phases build their UI.

**Every phase inherits (from `CLAUDE.md` + PRD §8/§9):** multi-tenant `providerId` scoping with a cross-tenant-denial test per repo (§8.2); TypeScript strict; `{ data } | { error }` responses; cursor pagination; money in minor units; ISO-8601 UTC; idempotency keys on side-effecting endpoints; unit + integration (real Postgres) + e2e tests with positive **and** negative paths; en/ar + RTL for anything user-facing.

---

## Phase status at a glance

| Phase | Name                                                          | Surface       | Status                                    |
| ----- | ------------------------------------------------------------- | ------------- | ----------------------------------------- |
| 0     | Substrate + Auth                                              | backend       | ✅ Done (merged)                          |
| 1     | Web Auth UI                                                   | web           | 🔜 Finishing (Task 12 e2e)                |
| 2     | Fleet Catalog                                                 | backend + web | ⬜ Planned                                |
| 3     | Booking Core + Pricing baseline                               | backend + web | ⬜ Planned                                |
| 4     | Payments                                                      | backend + web | ⬜ Planned                                |
| 5     | OTP Lock Box ★                                                | backend + web | ⬜ Planned                                |
| 6     | Notifications + Realtime                                      | backend + web | ⬜ Planned — **loop demoable**            |
| 7     | Pricing depth + Marketing/Promotions                          | backend + web | ⬜ Planned                                |
| 8     | Fleet Maintenance + Insurance/Docs                            | backend + web | ⬜ Planned                                |
| 9     | Provider Ops (staff, settings, branding, customers)           | backend + web | ⬜ Planned                                |
| 10    | Analytics & Reporting + KPIs                                  | backend + web | ⬜ Planned                                |
| 11    | Customer Support Management                                   | backend + web | ⬜ Planned — **web feature-complete**     |
| 12    | Mobile Foundation + Auth                                      | mobile        | ⬜ Planned                                |
| 13    | Mobile Browse / Search / Details                              | mobile        | ⬜ Planned                                |
| 14    | Mobile Booking / Checkout / Payment                           | mobile        | ⬜ Planned                                |
| 15    | Mobile OTP Pickup/Return + Docs                               | mobile        | ⬜ Planned                                |
| 16    | Mobile Tracking / History / Loyalty / Ratings                 | mobile        | ⬜ Planned — **product feature-complete** |
| H1–H5 | Hardening (auth ext, CI/CD, rate-limit, observability, infra) | cross         | ⬜ Interleaved                            |

---

## Phase 0 — Substrate + Auth ✅ DONE

**Goal:** Runnable monorepo + `auth` service with tenant scoping and JWTs.
**Delivered:** monorepo (`/apps /services /packages /infra`), `@car-rental/shared-types`, Postgres, `services/auth` (register/login/refresh/logout/me, argon2, JWT access+refresh, tenant scoping), 19 tests green. Merged to `main`.
**PRD coverage:** 6.1 (email/password baseline), 8.2 (tenant scoping), 8.5 (passwords + JWT, partial).
**Entities:** Provider, Customer (auth fields), StaffUser (auth fields).
**Spec:** `docs/superpowers/specs/2026-05-30-substrate-auth-slice-design.md`.

---

## Phase 1 — Web Auth UI 🔜 FINISHING

**Goal:** Provider staff can log in / register on the web dashboard; session persists; en/ar + RTL.
**Surface:** `apps/web` (React + Vite + TS).
**Status:** 11 of 12 plan tasks done. **Remaining: Task 12 — Playwright e2e (login ±, register ±, logout, reload-stays-signed-in, one Arabic RTL).**
**PRD coverage:** 7.1 (auth portion), 8.3 (i18n + RTL foundation).
**Spec/Plan:** `…specs/2026-06-06-web-auth-ui-design.md` · `…plans/2026-06-12-web-auth-ui-slice.md`.
**Exit criteria:** all unit + e2e green; typecheck/lint/build clean; RTL verified.

---

## Phase 2 — Fleet Catalog (backend + provider web)

**Goal:** A provider can build its bookable catalog: vehicles, categories, branches, and availability.
**New service:** `services/fleet`. **Web:** fleet CRUD, category management, branch management screens.
**PRD coverage:** 7.2 Fleet Catalog, 7.3 Vehicle Category, 7.7 Branch & Location; backs 6.2/6.3/6.6 (browse/details/branch APIs — provider UI now, customer UI deferred to Phase 13).
**Entities:** Vehicle, VehicleCategory, Branch.
**Key deliverables:**

- `fleet` REST endpoints (`/api/v1/vehicles`, `/categories`, `/branches`) with CRUD, images (S3/Cloudinary), specs, per-vehicle pricing hooks, availability query, cursor pagination.
- Vehicle availability model (a vehicle is unavailable for a window if booked or under maintenance — maintenance arrives Phase 8).
- Provider web: vehicle list/create/edit (image upload), category manager, branch manager (hours, zones; map optional here).
  **Dependencies:** Phase 0 (auth/tenant), Phase 1 (web shell).
  **Open decisions:** #2 Primary DB — **must be resolved before schema** (default Postgres).
  **Exit criteria:** provider CRUDs fleet/categories/branches scoped to its tenant; availability queryable for a date window; cross-tenant denial test; unit+integration+e2e (incl. negative: invalid specs, foreign-tenant access).

---

## Phase 3 — Booking Core + Pricing baseline (backend + provider web)

**Goal:** Bookings exist and move through their lifecycle; base pricing computes totals.
**New service:** `services/bookings` (+ pricing within fleet or bookings). **Web:** booking processing + management screens.
**PRD coverage:** 6.4 Booking Customization (API), 6.5 Flexible Rental Plans, 7.4 Real-Time Booking Processing (accept/reject, prep time), 7.5 Booking Management; base pricing portion of 7.8; backs 6.7 (summary calc API).
**Entities:** Booking (`PENDING → CONFIRMED → IN_PROGRESS → COMPLETED | CANCELLED`), PricingRule (base rate + daily/weekly/monthly/long-term).
**Key deliverables:**

- `bookings` endpoints: create (customer-context, via API/seed until mobile), list, get, transition (accept/reject/cancel), set prep time. Idempotency-Key on create.
- Pricing engine: total = plan × duration + extras + taxes/fees (minor units, ISO-4217). Tax/VAT stubbed pending decision #6.
- Validation: reject drop-off-before-pickup, past dates, below provider minimum rental period.
- Provider web: incoming-bookings queue (accept/reject), booking detail + lifecycle controls, history.
  **Dependencies:** Phase 2 (vehicles/branches/availability).
  **Open decisions:** #6 Tax/VAT (stub now, finalize in Phase 4/7).
  **Exit criteria:** booking lifecycle enforced (illegal transitions rejected); availability respected (no double-book); pricing correct for each plan; provider workflow works; tests incl. negative windows + tenant boundary.

---

## Phase 4 — Payments (backend + provider web)

**Goal:** A booking can be paid (card or cash-on-delivery) and becomes `CONFIRMED`; providers manage transactions and refunds.
**New service:** `services/payments`. **Web:** payment & financial management screens.
**PRD coverage:** 6.8 Payment Processing, 7.12 Payment & Financial Management, 8.6 Payments (platform-wide); completes 6.7 (pay step).
**Entities:** Payment.
**Key deliverables:**

- `PaymentGateway` adapter interface + implementations (Stripe/PayPal/local stub); never call SDKs from controllers.
- Card via tokenization (card data never touches our DB — PCI); cash-on-delivery first-class (booking proceeds unpaid, provider marks received at pickup).
- Idempotency-Key on charge; idempotent webhook handlers (dedupe on gateway event id); nightly reconcile job vs `Payment` records.
- Refunds via gateway API only (ledger never edited directly).
- On successful payment/COD-confirm → booking transitions to `CONFIRMED` (triggers Phase 5 OTP).
- Provider web: transactions list, refund action, financial records.
  **Dependencies:** Phase 3 (booking to attach payment to).
  **Open decisions:** #3 launch gateway(s); #6 Tax/VAT finalize for receipts.
  **Exit criteria:** sandbox card + COD both reach `CONFIRMED`; refund round-trips; webhook replay is idempotent; no card data persisted; tests incl. negative (declined card, duplicate webhook, refund of unpaid).

---

## Phase 5 — OTP Lock Box (backend + provider web) ★ DIFFERENTIATOR

**Goal:** A confirmed booking yields a single-use, time-bound, auditable OTP that releases the lock box and signs the contract.
**New service:** `services/otp`. **Web:** OTP management (issue/track/audit).
**PRD coverage:** 6.9 OTP-Based Vehicle Access, 7.6 OTP Management, 8.1 OTP Lock Box Flow; partial 6.15 (contract signed at pickup).
**Entities:** Otp (code **hashed** HMAC-SHA256 + server pepper; `bookingId, vehicleId, lockBoxId, validFrom, validUntil, consumedAt`).
**Key deliverables:**

- Issue: only when booking is `CONFIRMED`; **idempotent per booking** (retries return the same valid OTP, never a second).
- Consume: single-use + time-bound; valid → keys released + digital contract signature → booking `IN_PROGRESS`; expired/used/wrong → rejected.
- Lock box **vendor adapter interface** so the hardware can be swapped without touching booking logic.
- Audit log for every event: `issued, delivered, consumed, expired, regenerated`. Never store/log plaintext code.
- Provider web: issue/regenerate, live OTP status, audit trail view.
  **Dependencies:** Phase 4 (`CONFIRMED` trigger), Phase 6 wires delivery (push+SMS).
  **Open decisions:** #4 lock box vendor/provisioning API — **build behind the adapter** meanwhile.
  **Exit criteria:** idempotent issuance; single-use enforced (2nd attempt fails + audited); time-bound enforced; hashing verified (no plaintext in DB/logs); full audit; tests incl. negative + tenant boundary.

---

## Phase 6 — Notifications + Realtime (backend + provider web)

**Goal:** Events reach the right channels; OTP is delivered redundantly; provider sees live status. **Critical loop is now demoable end-to-end.**
**New service:** `services/notifications` + Socket.io realtime layer.
**PRD coverage:** 6.14 Notification System, 8.4 Notifications, 6.10 Real-Time Tracking (provider-web side; customer push lands in Phase 16), 7.4 realtime propagation.
**Key deliverables:**

- One outbound `notifications` service: push (FCM), SMS (Twilio), email; other services emit events, it decides channels.
- Localized templates (en + ar). OTP delivered via **both** push + SMS; delivery status logged, code never logged.
- Socket.io: booking status + OTP issuance + availability changes pushed to the provider web in real time.
  **Dependencies:** Phases 3–5 (events to react to).
  **Open decisions:** #5 SMS provider (default Twilio).
  **Exit criteria:** confirmation/OTP/payment/availability events fire correct channels; OTP push+SMS works (status logged, code not); provider web updates live; templates localized; tests.
  **★ Milestone:** book → pay → OTP issued+delivered → pickup (`IN_PROGRESS`) → return (`COMPLETED`) provable on backend + provider web.

---

## Phase 7 — Pricing & Revenue Depth + Marketing/Promotions (backend + web)

**Goal:** Providers run dynamic pricing and promotions.
**PRD coverage:** 7.8 Pricing & Revenue (full: dynamic + seasonal), 7.13 Marketing & Promotions, 6.12 Loyalty (provider-config side).
**Key deliverables:** dynamic/seasonal rate rules; discount codes (applied at checkout/Phase 3 pricing); campaigns; per-tenant loyalty/rewards configuration; push/email marketing via the notifications service.
**Dependencies:** Phases 3 (pricing), 6 (notifications).
**Exit criteria:** seasonal/dynamic rates apply; discount codes validated + applied; campaigns send; loyalty configured per tenant; tests incl. expired/invalid codes.

---

## Phase 8 — Fleet Maintenance + Insurance & Documentation (backend + web)

**Goal:** Track vehicle maintenance/condition and manage sensitive compliance documents.
**PRD coverage:** 7.9 Fleet Maintenance Tracking, 7.17 Insurance & Documentation; partial 6.15 (document storage).
**Entities:** MaintenanceRecord.
**Key deliverables:** schedule maintenance, history, inspections, condition; **a vehicle under maintenance is not bookable for affected windows** (feeds Phase 2 availability); insurance/registration/permit/compliance docs with **access-logging on every read** (sensitive).
**Dependencies:** Phase 2 (vehicles/availability).
**Exit criteria:** maintenance blocks bookable windows; condition tracked; every sensitive-doc read is access-logged; tests.

---

## Phase 9 — Provider Ops: Staff, Business Settings, Platform Config/Branding, Customer Accounts (backend + web)

**Goal:** Full provider operational controls and white-label branding.
**PRD coverage:** 7.18 Staff Management, 7.11 Business Settings, 7.16 Platform Configuration (incl. white-label branding + notification prefs), 7.10 Customer Account Management.
**Key deliverables:** staff sub-accounts with roles/permissions + activity logs (RBAC enforced server-side); business settings (hours, service areas, minimum rental period, cancellation policy, T&C) that **drive booking rules** (Phase 3); platform/system settings + per-tenant branding + notification preferences; provider views/manages customer accounts **within its own tenant only**.
**Dependencies:** Phases 0 (StaffUser), 3 (settings affect bookings).
**Exit criteria:** RBAC enforced (unauthorized staff action denied); settings change booking behavior; branding applies per tenant; customer mgmt tenant-scoped; tests incl. permission-denied + cross-tenant.

---

## Phase 10 — Analytics & Reporting + Dashboard KPIs (backend + web)

**Goal:** Providers see revenue, utilization, and insights.
**New service:** `services/reporting`.
**PRD coverage:** 7.14 Analytics & Reporting, 7.1 (KPI dashboard portion).
**Key deliverables:** aggregations for revenue, fleet utilization, customer insights, popular vehicles; dashboard KPIs (bookings/fleet/revenue) on provider home; all tenant-scoped.
**Dependencies:** Phases 3, 4 (booking/payment data to aggregate).
**Exit criteria:** reports + KPI cards render with correct tenant-scoped numbers; tests on aggregation correctness.

---

## Phase 11 — Customer Support Management (backend + web)

**Goal:** Providers handle support tickets and complaints. **Provider web dashboard is now feature-complete.**
**PRD coverage:** 7.15 Customer Support Management; provider side of 6.16 (emergency/during-rental support).
**Key deliverables:** support tickets lifecycle, complaints, communication logs.
**Dependencies:** Phases 0, 9 (customers/staff).
**Exit criteria:** ticket create→resolve, complaint handling, comms logs; tests.
**★ Milestone:** all 18 provider requirements (7.1–7.18) shipped on the web dashboard.

---

## Phase 12 — Mobile Foundation + Auth (React Native)

**Goal:** Customer can install the app and authenticate; i18n/RTL foundation on device.
**New app:** `apps/mobile` (React Native + TS).
**PRD coverage:** 6.1 (mobile auth), 8.3 (mobile RTL).
**Key deliverables:** RN scaffold, navigation, shared `apiClient`, i18n (en/ar) + RTL, email/password auth screens; Appium e2e on a physical device (headed).
**Dependencies:** Phase 0 (auth APIs).
**Open decisions:** #1 React Native vs Flutter — **confirm before scaffolding** (default RN + TS).
**Exit criteria:** register/login on device; session persists; RTL correct; Appium e2e green; tests.

---

## Phase 13 — Mobile Browse, Search & Details

**Goal:** Customers find vehicles.
**PRD coverage:** 6.2 Browse & Search, 6.3 Details & Specifications, 6.6 Pickup & Drop-off Options (map).
**Key deliverables:** search with filters (price, type, transmission, fuel, availability) respecting chosen dates/locations; unavailable vehicles not bookable; details (make/model/year/transmission/fuel/images/specs/pricing); branch picker with Google Maps.
**Dependencies:** Phase 2 (fleet APIs).
**Exit criteria:** filters work; availability respected; details + map render; tests incl. RTL.

---

## Phase 14 — Mobile Booking, Checkout & Payment

**Goal:** Customers book and pay on device.
**PRD coverage:** 6.4 Booking Customization, 6.5 Flexible Rental Plans, 6.7 Streamlined Checkout, 6.8 Payment Processing, 6.13 Address Management.
**Key deliverables:** date/location/scheduling selection; plan selection (daily/weekly/monthly/long-term); checkout with extras + itemized summary (localized currency); card (tokenized) + cash-on-delivery; saved/reusable pickup-drop-off addresses.
**Dependencies:** Phases 3 (booking/pricing), 4 (payments).
**Exit criteria:** end-to-end booking→payment on device; invalid windows rejected; COD + card both work; tests incl. negative.

---

## Phase 15 — Mobile OTP Pickup/Return + Digital Documentation

**Goal:** The keyless handover happens on the customer's device.
**PRD coverage:** 6.9 OTP-Based Vehicle Access (customer side), 6.15 Digital Documentation.
**Key deliverables:** receive OTP (push + SMS); OTP-entry/lock-box flow; digital contract signature → booking `IN_PROGRESS`; return flow; access to contracts, agreements, receipts.
**Dependencies:** Phases 5 (OTP), 6 (delivery).
**Exit criteria:** valid OTP pickup → `IN_PROGRESS`; expired/used rejected on device; contract signed; receipts available; **full RTL Arabic e2e of a complete customer flow** (per PRD §8.3); tests.

---

## Phase 16 — Mobile Tracking, History, Loyalty, Notifications, Support, Ratings

**Goal:** Round out the customer app. **Full product is now feature-complete.**
**PRD coverage:** 6.10 Real-Time Tracking, 6.11 Rental History, 6.12 Loyalty (customer side), 6.14 Notification System (customer push), 6.16 Emergency Support, 6.17 Ratings & Reviews.
**Entities:** Rating.
**Key deliverables:** live booking tracking (push/WebSocket); history with re-book + receipts; loyalty/rewards display; push notifications (confirmation, OTP, availability, payment, promos); emergency contact + during-rental support; optional rating (score + comment) **after `COMPLETED`**, tied to the customer's own booking.
**Dependencies:** Phases 6 (realtime/notifications), 7 (loyalty config), 11 (support), 3 (bookings).
**Exit criteria:** tracking live; history + rebook; loyalty visible; push works; support reachable; rating gated to own completed bookings; tests incl. negative (rate non-own / non-completed).
**★ Milestone:** all 17 customer requirements (6.1–6.17) + all 18 provider requirements shipped.

---

## Hardening phases (interleaved — schedule at planning, not strictly ordered)

- **H1 — Auth extensions:** social login (Google / Apple / Facebook) + phone-OTP. Completes PRD 6.1. (Earliest useful after Phase 1; mobile social after Phase 12.)
- **H2 — CI/CD pipeline:** typecheck / lint / unit / integration / e2e / build gates; no `--no-verify`; no force-push to `main` (CLAUDE.md §9). Stand up early, grow with each phase.
- **H3 — Rate limiting:** on auth, OTP, and payment endpoints at minimum (PRD §8.5). Land alongside/after Phase 5.
- **H4 — Observability:** structured JSON logs with request ids, metrics, no PII/card/OTP/JWT in logs (PRD §8.5).
- **H5 — Infra:** complete `docker-compose` (Postgres, Redis, gateway mock), secret manager for non-dev, hosting/region. Gated by open decision #7 (data residency).

---

## Requirements coverage matrix (proof nothing is missed)

**Customer (PRD §6):**

| Req  | Title                            | Phase                                        |
| ---- | -------------------------------- | -------------------------------------------- |
| 6.1  | Registration & Authentication    | 0 (email/pw), 12 (mobile), H1 (social/phone) |
| 6.2  | Vehicle Browse & Search          | 2 (API), 13 (mobile UI)                      |
| 6.3  | Vehicle Details & Specifications | 2 (API), 13 (mobile UI)                      |
| 6.4  | Booking Customization            | 3 (API), 14 (mobile UI)                      |
| 6.5  | Flexible Rental Plans            | 3, 14                                        |
| 6.6  | Pickup & Drop-off Options        | 2 (branches), 13 (map)                       |
| 6.7  | Streamlined Checkout             | 3 (calc), 14 (UI)                            |
| 6.8  | Payment Processing               | 4 (backend), 14 (mobile UI)                  |
| 6.9  | OTP-Based Vehicle Access         | 5 (backend), 15 (mobile UI)                  |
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

**Cross-cutting (PRD §8):** 8.1 OTP → Phase 5; 8.2 Multi-tenancy → every phase (inherited); 8.3 i18n/RTL → 1 (web), 12/15 (mobile), every UI phase; 8.4 Notifications → 6; 8.5 Security & PII → 0/4/5 + H3/H4; 8.6 Payments → 4.

**Core entities (CLAUDE.md §9 / `backend.md`):** Provider→0 · Branch→2 · VehicleCategory→2 · Vehicle→2 · PricingRule→3 · Customer→0/9 · Booking→3 · Payment→4 · Otp→5 · MaintenanceRecord→8 · Rating→16 · StaffUser→0/9.

**Open decisions (PRD §10) gated:** #1 RN/Flutter → Phase 12 · #2 DB → Phase 2 · #3 gateway → Phase 4 · #4 lock box vendor → Phase 5 (adapter) · #5 SMS → Phase 6 · #6 Tax/VAT → Phase 3/4 · #7 data residency → H5.

---

_Created 2026-06-13. Derived from PRD (2026-05-30, refined 2026-06-13) and `CLAUDE.md`. This roadmap sequences the product; each phase's exact scope and bite-sized tasks are fixed in its own spec + `writing-plans` plan at kickoff. Update this file when phase scope or ordering changes._
