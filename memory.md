# Project Memory — Car Rental Platform

Persistent notes for future sessions. Update this file when a decision is made, a constraint is discovered, or context changes.

---

## Project Identity
- **Name:** Space-O Car Rental Platform
- **Client:** Nael Mattar
- **Type:** White-label, mobile (customer) + web (service provider) car rental platform
- **Source of truth (requirements):** `Space-O_Car_Rental_Platform_Key_Features_(SOW)_Information_07-08-2025.docx 1.pdf` (SOW v1.0, 2025-08-07)
- **Project guide:** `CLAUDE.md` in this folder — read it before coding.
- **Status:** Greenfield. No code written yet.

## Hard Constraints (do not violate)
- Exactly two roles: **Customer** (mobile only) and **Service Provider** (web only). No third role.
- OTP-based lock box is the **only** vehicle handover mechanism. No physical key exchange flow.
- Multi-tenant: every persisted record scoped by `providerId`. Cross-tenant reads = security bug.
- Languages: English + Arabic. RTL must work end-to-end on every user-facing screen.
- Card data never enters our DB. Gateway tokenization only (PCI scope minimized).
- OTP codes are stored **hashed** and never logged in plaintext.

## Decisions Made
- **Mobile framework:** Default = **React Native + TypeScript** (Flutter is an alternative pending client confirmation).
- **Web:** React.js + TypeScript (Vite).
- **Backend:** Node.js + Express.js + TypeScript.
- **Database:** Default = **PostgreSQL** (MongoDB is an alternative pending confirmation).
- **Auth:** JWT (short-lived access + rotating refresh).
- **Realtime:** Socket.io.
- **Push:** Firebase Cloud Messaging. **SMS:** Twilio.
- **API style:** REST, versioned `/api/v1/...`.
- **Architecture:** Microservices split along bookings / payments / notifications / fleet seams. Do not split further without a real reason.
- **Repo style:** Monorepo (`/apps`, `/services`, `/packages`, `/infra`).
- **Branching:** Trunk-based, Conventional Commits.
- **Engineering principles** (from `CLAUDE.md` §2, adapted from multica-ai reference): Think Before Coding · Simplicity First · Surgical Changes · Goal-Driven Execution.

## Open Questions (block work that depends on them)
- [ ] Confirm mobile framework: React Native vs Flutter.
- [ ] Confirm primary DB: PostgreSQL vs MongoDB.
- [ ] Specific local payment gateway(s) for the launch market.
- [ ] Lock box hardware vendor + OTP provisioning API contract.
- [ ] SMS provider in the target region (Twilio vs local).
- [ ] Tax/VAT rules per provider locale.
- [ ] Data residency requirements.

## Testing Conventions (from user global CLAUDE.md)
- Playwright runs in **headed mode** with **HTML report** by default.
- Selectors generated via `npx playwright codegen <url> --headed`. Never guess. Use `data-testid` and avoid multi-match selectors.
- Always include **positive + negative** scenarios unless told otherwise.
- Appium (mobile) runs headed on a physical device.
- **Always confirm exact URL + credentials with the user** before running tests against any deployed environment.
- Never misreport test results — failing tests are reported as failing with details.
- Never mock the database in integration tests.

## Bug Reporting Convention
- Target tracker: **MantisBT**.
- Before formatting a bug report, confirm category and priority options from the actual MantisBT instance.

## Critical Path Flows (must have e2e coverage)
1. Customer signup → booking → payment → OTP → pickup → return → rating
2. Provider login → fleet CRUD → accept booking → issue OTP → close booking
3. Refund / cancellation flow
4. RTL Arabic on at least one full customer flow

## Reference Material
- Reference CLAUDE.md style guide: `https://github.com/multica-ai/andrej-karpathy-skills/blob/main/CLAUDE.md`
- Project guide: `./CLAUDE.md`
- SOW: `./Space-O_Car_Rental_Platform_Key_Features_(SOW)_Information_07-08-2025.docx 1.pdf`

---

*Last updated: 2026-05-30*
