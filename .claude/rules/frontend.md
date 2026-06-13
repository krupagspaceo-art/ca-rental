---
paths:
  - 'apps/**/*.{ts,tsx,css}'
---

# Frontend Standards (React / React Native)

> Loads when working under `apps/**`. Cross-cutting principles, tech stack, and security live in the root `CLAUDE.md`.

## Component conventions

- Functional components + hooks only. No class components.
- Co-locate component, styles, and tests in the same folder.
- Data fetching via a single layer (React Query or RTK Query) — no ad-hoc `fetch` calls inside components.
- All user-facing strings go through the i18n layer. No hard-coded English in JSX.
- RTL: every layout must work in both LTR (English) and RTL (Arabic). Use logical CSS properties (`margin-inline-start`, etc.) not directional ones.

## Internationalization (i18n)

- **Languages:** English (`en`) + Arabic (`ar`).
- **Library:** `i18next` (web + RN). One shared keys file per app; no duplicate keys across files.
- **RTL:** Arabic flips the layout. Test every screen in both directions.
- **Pluralization & numbers:** Use ICU MessageFormat. Don't concatenate strings.
- **Dates:** Localized via `Intl.DateTimeFormat`. Default timezone for display is the provider's configured timezone.
- **Currency:** Symbol + position varies by locale — let the formatter handle it.
