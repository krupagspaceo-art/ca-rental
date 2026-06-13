# Architecture

> System architecture for the Space-O Car Rental Platform. Referenced from the root `CLAUDE.md` §5. The multi-tenant `providerId` scoping rule is a security requirement — it also lives in `CLAUDE.md` (Security & Compliance).

## High-level

- **Pattern:** Microservices (separate services for **bookings**, **payments**, **notifications**, **fleet**). Start by carving services along these seams — do not split further until a real reason appears.
- **Style:** API-first. The mobile and web frontends are independent consumers of the same REST APIs.
- **Sync model:** Real-time updates pushed via WebSockets (booking status, OTP issuance, availability changes).
- **Tenancy:** White-label means **multi-tenant**. Every persisted record must be scoped by `providerId` (tenant id). Cross-tenant reads are a security bug.

## Suggested repository layout (monorepo)

```
/apps
  /mobile        # Customer app (React Native or Flutter — see Tech Stack)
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

## Tech Stack (full per-layer notes)

Locked unless a written ADR overrides it. The core decisions are summarized in `CLAUDE.md` §6.

| Layer              | Choice                                  | Notes                                                                                                |
| ------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Mobile             | **React Native** (preferred) or Flutter | Pick one and stick with it. Don't mix. Default: React Native + TypeScript                            |
| Web                | **React.js + TypeScript**               | Vite-based build, functional components only                                                         |
| Backend            | **Node.js + Express.js + TypeScript**   | One language across the stack                                                                        |
| Database           | **PostgreSQL** (default) or MongoDB     | Default to Postgres unless a service has clear document-store needs (e.g. flexible vehicle metadata) |
| Auth               | **JWT** (access + refresh)              | Short-lived access, rotating refresh; store hashed refresh tokens server-side                        |
| Payments           | Stripe / PayPal / Local gateway         | Gateway adapter pattern — never call gateway SDKs directly from controllers                          |
| Realtime           | **Socket.io**                           | For booking status, OTP delivery confirmation, availability                                          |
| SMS / OTP delivery | **Twilio**                              | For OTP SMS delivery (push via FCM is parallel channel)                                              |
| File storage       | AWS S3 / Cloudinary                     | Vehicle images, contracts, receipts                                                                  |
| Maps               | Google Maps API                         | Branch mapping, GPS                                                                                  |
| Push               | Firebase Cloud Messaging                | iOS + Android                                                                                        |
| API style          | **REST**                                | Versioned: `/api/v1/...`                                                                             |
| State (web/mobile) | Redux Toolkit or Context API            | Redux for cross-feature state, Context for local                                                     |
| VCS                | Git                                     | Trunk-based                                                                                          |
| Hosting            | AWS / GCP / Azure                       | Container-based                                                                                      |
