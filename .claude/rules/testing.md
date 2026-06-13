---
paths:
  - '**/*.{test,spec}.{ts,tsx}'
  - '**/tests/**'
---

# Testing Strategy

> Loads when working with test files. Mirrors the SOW commitment: unit + integration + e2e.

## Unit

- Pure functions, services, reducers. Fast, no I/O.

## Integration

- Real DB (Postgres via Docker), real HTTP layer, mocked external gateways only.
- **Never mock the database** in integration tests — mocked tests have masked migration failures in the past.

## End-to-end

- **Web:** Playwright. Headed mode by default, HTML report generated and served (per user CLAUDE.md preference).
- **Mobile:** Appium on a physical device, headed mode.
- **Selectors:** Generate with `npx playwright codegen <url> --headed` first. Use `data-testid`. Never guess selectors. Never use selectors that match multiple elements.
- **Scenarios:** Always include both **positive and negative** paths unless explicitly told otherwise.
- **Reporting:** Never misreport. If a test fails, report it as failing with details.

## Critical paths that must have e2e coverage

- Customer signup → booking → payment → OTP → pickup → return → rating
- Provider login → fleet CRUD → accept booking → issue OTP → close booking
- Refund/cancellation flow
- RTL Arabic on at least one full customer flow
