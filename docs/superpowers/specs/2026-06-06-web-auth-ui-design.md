# Web Auth UI Slice — Design

> Provider-facing web dashboard **authentication UI** (login + public staff register) built on the existing `auth` backend service. First frontend slice of the Space-O Car Rental Platform.

**Date:** 2026-06-06
**Depends on:** the auth service merged in `2026-05-30-substrate-auth-slice` (endpoints under `/api/v1/auth`).
**Reference:** `CLAUDE.md` §6 (tech stack), §7.3 (frontend standards), §8 (API), §10 (i18n/RTL), §12 (testing), §13 (security).

---

## 1. Goal

Stand up the `apps/web` React app with two public pages — **Login** and **Register** — that authenticate a service-provider staff user against the existing auth API, persist the session across reloads via silent refresh, and work in both English (LTR) and Arabic (RTL). A successful login (or register → auto-login) swaps the form for a "Signed in as {name}" confirmation with a Logout button.

This is an **auth-only** slice. There is **no protected dashboard, no route guard, no fleet/booking UI** — those are later slices.

### Out of scope (deferred)
- Authenticated dashboard shell, protected routes, any business screens.
- Password reset UI (the API has no reset endpoints yet).
- Social / phone login (customer-app concerns; this is the provider web dashboard).
- A real white-label theming system (we use a single themeable accent/logo via config; per-tenant theming is later).

### Scope note / SOW deviation
The white-label model has **no public provider/staff signup** — providers are pre-provisioned tenants and staff are normally created by an admin from within the dashboard ("Staff Management", `CLAUDE.md §4.2`). This slice intentionally ships a **public `/register` page** at the user's request. It is functional (it calls the real `/auth/register`) but does **not** reflect the eventual production flow; the authenticated admin-creates-staff screen remains a future slice.

---

## 2. Architecture & Stack

New npm-workspace **`apps/web`** (add `apps/*` to the root `workspaces`).

| Concern | Choice |
|---|---|
| Framework | React 18 + TypeScript (strict), functional components only |
| Build/dev | Vite |
| Routing | React Router (`/login`, `/register`) |
| Session state | React Context (`AuthContext`) — access token + user held in memory |
| Data fetching | TanStack **React Query** — the single data layer (no ad-hoc `fetch` in components) |
| Styling | Plain **CSS Modules** + logical CSS properties (`margin-inline-start`, etc.) for RTL |
| Forms/validation | Controlled inputs + **Zod** client-side validation (mirrors the API contract) |
| i18n | **i18next** + `react-i18next`, `en` + `ar` resource files, `dir` switching |
| Look | "Direction B" — split brand panel (car photography + tenant logo/tagline) beside the form; blue accent |

### Configuration (build-time env, `apps/web/.env`)
- `VITE_API_BASE_URL` — auth API base. Default `http://localhost:4000/api/v1`.
- `VITE_PROVIDER_ID` — the tenant (provider) UUID baked into this white-label build. For local dev, set to the seeded demo provider's id. Forms never display or ask for it.

`.env.example` is committed; real `.env` is gitignored.

---

## 3. Components (units, each with one responsibility)

```
apps/web/
├── index.html
├── package.json            # @car-rental/web
├── tsconfig.json
├── vite.config.ts
├── .env.example
├── playwright.config.ts
├── src/
│   ├── main.tsx            # mount React, providers (QueryClient, Auth, i18n, Router)
│   ├── App.tsx             # <Routes>: /login, /register, redirect * → /login
│   ├── config.ts           # reads import.meta.env (VITE_API_BASE_URL, VITE_PROVIDER_ID)
│   ├── lib/
│   │   └── apiClient.ts    # typed fetch wrapper: base URL, auth header, refresh-on-401, {data}/{error}
│   ├── auth/
│   │   ├── AuthContext.tsx # provides { user, status, login, register, logout }
│   │   ├── useAuth.ts
│   │   └── tokenStorage.ts # refresh-token get/set/clear in localStorage
│   ├── pages/
│   │   ├── LoginPage.tsx        (+ .module.css)   # form OR signed-in confirmation
│   │   └── RegisterPage.tsx     (+ .module.css)
│   ├── components/
│   │   ├── BrandPanel.tsx       (+ .module.css)   # car-photo brand panel
│   │   ├── LanguageToggle.tsx                     # EN | ع, sets dir + persists choice
│   │   └── Field.tsx                              # label + input + inline error
│   ├── schemas/
│   │   └── auth.schemas.ts  # zod: loginSchema, registerSchema (password ≥ 8)
│   └── i18n/
│       ├── index.ts
│       ├── en.json
│       └── ar.json
└── tests/                  # Playwright e2e (unit tests co-located under src/)
```

**`apiClient.ts`** is the only place that talks HTTP. Public surface: `apiClient.post(path, body, { auth })` / `.get(path, { auth })` returning a discriminated `{ data } | { error: { code, message } }`. It injects `Authorization: Bearer <accessToken>` when `auth` is set, and on a `401` performs **one** silent `/auth/refresh` then retries; if refresh fails it clears the session and surfaces the error.

**`AuthContext`** owns session state and exposes actions; pages never call `apiClient` for auth directly — they call `useAuth()`.

---

## 4. Auth Data Flow

Token model (per §1 decision): **access token in memory** (Context), **refresh token in `localStorage`**. The API returns both in the JSON body (no cookies).

- **Login.** `login(email, password)` → `POST /auth/login { providerId: VITE_PROVIDER_ID, email, password }`.
  - `200` → store refresh token (localStorage) + access token (memory) + `user`; LoginPage swaps to the signed-in confirmation.
  - `401 INVALID_CREDENTIALS` → form-level "Invalid email or password".
  - `400 VALIDATION_ERROR` → inline field errors.
- **Register.** `register({ firstName, lastName, email, password })` → `POST /auth/register { providerId, role: 'staff', firstName, lastName, email, password }`.
  - `201` → immediately call `login()` with the same credentials → signed-in confirmation.
  - `409 EMAIL_ALREADY_REGISTERED` → "That email is already registered".
  - `400` (validation or "Unknown provider") → field/form error.
- **Logout.** `logout()` → `POST /auth/logout` (Bearer) → clear localStorage + memory → back to the login form.
- **Boot / silent refresh.** On app mount, `AuthContext` reads the stored refresh token; if present → `POST /auth/refresh` → set new access token → `GET /me` → set `user` (status `authenticated`); else status `unauthenticated`. A reload therefore keeps the user signed in. (Refresh rotates the token — store the new refresh token returned by `/auth/refresh`.)

`status` is `'loading' | 'authenticated' | 'unauthenticated'`; pages render a spinner while `loading` to avoid a form flash before boot refresh resolves.

---

## 5. Error Handling & i18n / RTL

- **Errors.** API responses carry `error.code` (the `ErrorCode` enum from `@car-rental/shared-types`). The UI maps **codes** (not server message strings) to localized copy, shown as inline field errors and/or a form-level banner. Network/unknown failures → a generic localized "Something went wrong" message. The raw server `message` is never shown verbatim.
- **i18n.** Every user-facing string is an i18next key in `en.json` + `ar.json` (no hard-coded English in JSX). ICU/interpolation for the "Signed in as {name}" line.
- **RTL.** Selecting Arabic sets `document.documentElement.dir = 'rtl'` (and `lang`), and layout relies on logical CSS properties so the split panel and form mirror correctly. The language choice persists in `localStorage`. Both directions are part of the test matrix.

---

## 6. Testing

Per `CLAUDE.md §12` (both positive and negative paths).

- **Unit** (Vitest + React Testing Library, co-located `*.test.tsx`):
  - Zod `loginSchema` / `registerSchema` (valid + invalid: bad email, short password).
  - `AuthContext` logic: login stores tokens + user; logout clears; boot refresh sets `authenticated` when a refresh token exists.
  - `apiClient` refresh-on-401: a 401 triggers one refresh + retry; a failed refresh clears the session.
  - `LanguageToggle` sets `dir`/`lang` and persists the choice.
- **e2e** (Playwright, **headed**, **HTML report** generated and served — per user `CLAUDE.md`):
  - Login success → signed-in confirmation shows the user's name.
  - Login wrong password → `INVALID_CREDENTIALS` error visible, no session.
  - Register new staff → auto-login → signed-in confirmation.
  - Register duplicate email → `EMAIL_ALREADY_REGISTERED` error.
  - Logout → returns to the login form; reload stays logged out.
  - Reload while signed in → still signed in (silent refresh).
  - **One full Arabic (RTL) pass** of the login flow.
  - Selectors via `data-testid`, generated/verified with `npx playwright codegen` against the running app — never guessed, never multi-match.
  - **Preconditions:** the auth service running on `VITE_API_BASE_URL` against a DB seeded with the demo provider, and `VITE_PROVIDER_ID` set to that provider's id. `playwright.config.ts` holds the base URL (confirm exact URL/credentials before any run, per `CLAUDE.md §16`).

---

## 7. Definition of Done

- [ ] `apps/web` builds and runs (`vite dev`); login + register work against a running auth API + seeded provider.
- [ ] Login (success / wrong password / validation), register (success / duplicate / unknown provider), logout, and silent-refresh-on-reload all behave as specified.
- [ ] Session: access token in memory, refresh token in localStorage, rotated on refresh; 401 triggers one refresh-and-retry.
- [ ] All strings localized `en` + `ar`; the flow works in both LTR and RTL.
- [ ] Unit tests pass; Playwright e2e covers the positive + negative paths above incl. one Arabic RTL pass; HTML report generated.
- [ ] `npm run typecheck` / `lint` clean for the new workspace; no `any`, no ad-hoc `fetch` in components.
- [ ] No tokens/PII logged; `.env` gitignored, `.env.example` committed.
- [ ] Spec + plan committed under `docs/superpowers/`.

## 8. Open questions / follow-ups

- Provider id discovery for real white-label builds (subdomain → providerId) is deferred; this slice hardcodes `VITE_PROVIDER_ID`.
- "Remember me" / session length controls — not in this slice.
- Replacing the public `/register` with the authenticated admin-creates-staff flow — future "Staff Management" slice.
