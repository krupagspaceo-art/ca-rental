# Project Notes

> Reference facts, local-dev setup, and open decisions for the Space-O Car Rental Platform. Referenced from the root `CLAUDE.md`. The behavioral scope guard ("what we are NOT building") stays in `CLAUDE.md` §1.

## Project Overview

- **Client:** Nael Mattar
- **Type:** Mobile + Web-based white-label car rental platform
- **SOW reference:** `Space-O_Car_Rental_Platform_Key_Features_(SOW)_Information_07-08-2025.docx 1.pdf`
- **Versioning baseline:** SOW v1.0 (2025-08-07)
- **Primary differentiator:** OTP-based lock box for keyless vehicle handover — no physical key exchange at pickup
- **Languages:** Arabic + English (RTL must work end-to-end)
- **Deployment model:** White-label — each service provider gets their own branded build/tenant

## Environment & Local Development

- `.env.example` documents every required variable.
- `docker-compose.yml` brings up Postgres, Redis (if used), and a localstack/Stripe mock for offline dev.
- Seed scripts create: one provider, two branches, a small fleet, one test customer.
- Local URLs and credentials are configured in `playwright.config.ts` / `.env`. Always confirm exact URL and credentials with the user before running tests against any deployed environment.

## Open Questions / Decisions To Make

Track these here as they're answered. Don't silently pick a side.

- [ ] Mobile framework: **React Native** (default) vs Flutter — confirm with client.
- [ ] Primary DB: **PostgreSQL** (default) vs MongoDB — confirm before schema work begins.
- [ ] Specific local payment gateway(s) required for the launch market.
- [ ] Lock box hardware vendor / API contract for OTP provisioning.
- [ ] SMS provider in the target region (Twilio vs local SMS gateway).
- [ ] Tax/VAT handling rules per provider locale.
- [ ] Data residency requirements (does data have to stay in a specific region?).
