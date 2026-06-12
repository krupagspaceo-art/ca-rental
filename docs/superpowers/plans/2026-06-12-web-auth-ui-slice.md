# Web Auth UI Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `apps/web` React app with public **Login** and **Register** pages that authenticate a provider staff user against the existing auth API, persist the session across reloads via silent refresh, and work in English (LTR) + Arabic (RTL).

**Architecture:** New npm-workspace `apps/web` (Vite + React 18 + TS strict). A single `apiClient` module is the only HTTP surface (Bearer header + one refresh-and-retry on 401). `AuthContext` owns session state (`user`, `status`) and exposes `login`/`register`/`logout`; the access token lives in `apiClient` module memory, the refresh token in `localStorage`. Pages call `useAuth()`, never `apiClient` directly. i18next drives strings + `dir`; CSS Modules with logical properties handle RTL.

**Tech Stack:** React 18, TypeScript (strict), Vite, React Router, TanStack React Query (provider wired for later data slices), i18next/react-i18next, Zod, CSS Modules. Tests: Vitest + React Testing Library (unit), Playwright headed + HTML report (e2e).

**Source-of-truth facts (verified against the running auth service):**
- Base URL `http://localhost:4000/api/v1`. Endpoints: `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout` (Bearer), `GET /auth/me` (Bearer).
- Success envelope `{ data: ... }`; error envelope `{ error: { code, message, details? } }` where `code` is `ErrorCode` from `@car-rental/shared-types` (`VALIDATION_ERROR`, `INVALID_CREDENTIALS`, `INVALID_TOKEN`, `EMAIL_ALREADY_REGISTERED`, `USER_NOT_FOUND`, `INTERNAL_ERROR`).
- `POST /auth/login` body `{ providerId, email, password }` → `200 { data: { accessToken, refreshToken, user } }`; `user = { id, email, firstName, lastName, userType, providerId }`. Bad creds → `401 INVALID_CREDENTIALS`.
- `POST /auth/register` body `{ providerId, role, email, password, firstName, lastName }` → `201 { data: { userId } }` (**no tokens** — register is followed by a login call). Duplicate → `409 EMAIL_ALREADY_REGISTERED`; unknown provider → `400 VALIDATION_ERROR`.
- `POST /auth/refresh` body `{ refreshToken }` → `200 { data: { accessToken, refreshToken } }` (**no user**). Rotates the refresh token.
- `POST /auth/logout` (Bearer) → `200 { data: { ok: true } }`. `GET /auth/me` (Bearer) → `200 { data: { user } }`.
- Seed (`npm -w @car-rental/auth run seed`): provider slug `demo`, staff `owner@demo.test` / `Passw0rd!`. The provider id is a generated UUID — read it for `VITE_PROVIDER_ID` (see Task 1).

**Plan refinements beyond the spec's component list (intentional, for DRY):** two small extra components — `AuthLayout` (split brand-panel + form shell, used by both pages) and `SignedIn` (the "Signed in as {name}" + Logout block, rendered by both pages when authenticated). Everything else matches the spec file tree.

---

## File Structure

```
apps/web/
├── package.json              # @car-rental/web
├── tsconfig.json
├── vite.config.ts            # Vite + Vitest config
├── playwright.config.ts
├── index.html
├── .env.example
├── .eslintrc.cjs             # browser env + react plugins (overrides root node env)
├── src/
│   ├── main.tsx              # mount: I18next, QueryClient, Router, Auth providers
│   ├── App.tsx               # Routes: /login, /register, * → /login
│   ├── config.ts             # import.meta.env (apiBaseUrl, providerId)
│   ├── vite-env.d.ts         # ImportMetaEnv typing
│   ├── test/setup.ts         # jest-dom for Vitest
│   ├── lib/
│   │   └── apiClient.ts      # the only HTTP surface; refresh-on-401
│   ├── auth/
│   │   ├── tokenStorage.ts   # refresh token in localStorage
│   │   ├── AuthContext.tsx   # AuthProvider + context + types
│   │   └── useAuth.ts        # useAuth() hook
│   ├── schemas/
│   │   └── auth.schemas.ts   # zod loginSchema, registerSchema
│   ├── i18n/
│   │   ├── index.ts          # i18next init + applyDirection
│   │   ├── en.json
│   │   └── ar.json
│   ├── components/
│   │   ├── AuthLayout.tsx (+ .module.css)
│   │   ├── BrandPanel.tsx (+ .module.css)
│   │   ├── LanguageToggle.tsx (+ .module.css)
│   │   ├── Field.tsx (+ .module.css)
│   │   └── SignedIn.tsx
│   └── pages/
│       ├── LoginPage.tsx (+ .module.css)
│       └── RegisterPage.tsx (+ .module.css)
└── tests/
    ├── login.spec.ts
    ├── register.spec.ts
    └── rtl.spec.ts
```

Modify: root `package.json` (add `apps/*` to `workspaces`), root `.gitignore` (Playwright artifacts).

---

## Task 1: Scaffold the `apps/web` workspace

**Files:**
- Modify: `package.json` (root, line `"workspaces": ["packages/*", "services/*"]`)
- Modify: `.gitignore` (root)
- Create: `apps/web/package.json`, `apps/web/tsconfig.json`, `apps/web/vite.config.ts`, `apps/web/index.html`, `apps/web/.env.example`, `apps/web/.eslintrc.cjs`, `apps/web/src/vite-env.d.ts`, `apps/web/src/test/setup.ts`, `apps/web/src/main.tsx`, `apps/web/src/App.tsx`

- [ ] **Step 1: Add `apps/*` to root workspaces**

In root `package.json` change the workspaces line to:

```json
  "workspaces": ["packages/*", "services/*", "apps/*"],
```

- [ ] **Step 2: Add Playwright artifacts to root `.gitignore`**

Append to root `.gitignore`:

```
playwright-report/
test-results/
.playwright/
```

- [ ] **Step 3: Create `apps/web/package.json`**

```json
{
  "name": "@car-rental/web",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "typecheck": "tsc --noEmit",
    "lint": "eslint . --max-warnings=0",
    "test": "vitest run",
    "test:e2e": "playwright test --headed --reporter=html"
  },
  "dependencies": {
    "@car-rental/shared-types": "*",
    "@tanstack/react-query": "^5.51.0",
    "i18next": "^23.12.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-i18next": "^15.0.0",
    "react-router-dom": "^6.26.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@playwright/test": "^1.46.0",
    "@testing-library/jest-dom": "^6.4.8",
    "@testing-library/react": "^16.0.0",
    "@testing-library/user-event": "^14.5.2",
    "@types/react": "^18.3.3",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.1",
    "eslint-plugin-react": "^7.35.0",
    "eslint-plugin-react-hooks": "^4.6.2",
    "jsdom": "^24.1.1",
    "vite": "^5.4.0",
    "vitest": "^2.0.5"
  }
}
```

- [ ] **Step 4: Create `apps/web/tsconfig.json`**

This is a standalone config (NOT part of the root `tsc -b` composite — Vite needs DOM lib, JSX, and bundler resolution). It is verified via the workspace `typecheck` script.

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "resolveJsonModule": true,
    "allowImportingTsExtensions": true,
    "noEmit": true,
    "types": ["vite/client", "vitest/globals", "@testing-library/jest-dom"]
  },
  "include": ["src", "vite.config.ts"]
}
```

- [ ] **Step 5: Create `apps/web/vite.config.ts`**

```ts
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: './src/test/setup.ts',
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
```

- [ ] **Step 6: Create `apps/web/.eslintrc.cjs`**

The root config sets `env: node`; this nested config adds browser env + React rules for files under `apps/web`.

```js
module.exports = {
  env: { browser: true, es2022: true },
  parser: '@typescript-eslint/parser',
  parserOptions: { ecmaVersion: 2022, sourceType: 'module', ecmaFeatures: { jsx: true } },
  plugins: ['@typescript-eslint', 'react', 'react-hooks'],
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
    'plugin:react/recommended',
    'plugin:react-hooks/recommended',
  ],
  settings: { react: { version: 'detect' } },
  rules: {
    'react/react-in-jsx-scope': 'off',
    'react/prop-types': 'off',
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  },
};
```

- [ ] **Step 7: Create `apps/web/index.html`**

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Car Rental — Provider Dashboard</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 8: Create `apps/web/.env.example`**

```
VITE_API_BASE_URL=http://localhost:4000/api/v1
VITE_PROVIDER_ID=00000000-0000-0000-0000-000000000000
```

- [ ] **Step 9: Create `apps/web/src/vite-env.d.ts`**

```ts
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_PROVIDER_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
```

- [ ] **Step 10: Create `apps/web/src/test/setup.ts`**

```ts
import '@testing-library/jest-dom';
```

- [ ] **Step 11: Create placeholder `apps/web/src/App.tsx`**

(Replaced with real routes in Task 11; a minimal version now lets the app boot.)

```tsx
export function App() {
  return <div data-testid="app-root">Car Rental</div>;
}
```

- [ ] **Step 12: Create placeholder `apps/web/src/main.tsx`**

(Providers added in Task 11.)

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
```

- [ ] **Step 13: Install dependencies**

Run: `npm install`
Expected: completes without error; `apps/web` symlinked into the workspace, `@car-rental/shared-types` resolvable.

- [ ] **Step 14: Verify build + typecheck**

Run: `npm -w @car-rental/web run build`
Expected: `tsc --noEmit` passes and `vite build` emits `apps/web/dist` with no errors.

- [ ] **Step 15: Commit**

```bash
git add package.json .gitignore apps/web
git commit -m "feat(web): scaffold apps/web workspace (vite + react + ts strict)"
```

---

## Task 2: `config.ts` — build-time configuration

**Files:**
- Create: `apps/web/src/config.ts`
- Test: `apps/web/src/config.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { config } from './config';

describe('config', () => {
  it('exposes apiBaseUrl and providerId strings', () => {
    expect(typeof config.apiBaseUrl).toBe('string');
    expect(typeof config.providerId).toBe('string');
  });

  it('defaults apiBaseUrl to the local auth API when env is unset', () => {
    // Vitest runs with no VITE_API_BASE_URL set → falls back to the default.
    expect(config.apiBaseUrl).toBe('http://localhost:4000/api/v1');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- config`
Expected: FAIL — `Cannot find module './config'`.

- [ ] **Step 3: Create `apps/web/src/config.ts`**

```ts
export const config = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1',
  providerId: import.meta.env.VITE_PROVIDER_ID ?? '',
} as const;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- config`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/config.ts apps/web/src/config.test.ts
git commit -m "feat(web): config reads VITE_API_BASE_URL and VITE_PROVIDER_ID"
```

---

## Task 3: Zod validation schemas

**Files:**
- Create: `apps/web/src/schemas/auth.schemas.ts`
- Test: `apps/web/src/schemas/auth.schemas.test.ts`

Validation messages are **i18n keys** (not English) — pages translate them with `t(issue.message)`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from 'vitest';
import { loginSchema, registerSchema } from './auth.schemas';

describe('loginSchema', () => {
  it('accepts a valid login', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'x' }).success).toBe(true);
  });
  it('rejects a bad email with the i18n key', () => {
    const r = loginSchema.safeParse({ email: 'nope', password: 'x' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe('validation.email');
  });
  it('rejects an empty password', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: '' }).success).toBe(false);
  });
});

describe('registerSchema', () => {
  it('accepts a valid registration', () => {
    expect(
      registerSchema.safeParse({
        firstName: 'A',
        lastName: 'B',
        email: 'a@b.com',
        password: 'Passw0rd!',
      }).success,
    ).toBe(true);
  });
  it('rejects a short password with the i18n key', () => {
    const r = registerSchema.safeParse({
      firstName: 'A',
      lastName: 'B',
      email: 'a@b.com',
      password: 'short',
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.some((i) => i.message === 'validation.passwordMin')).toBe(true);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- auth.schemas`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `apps/web/src/schemas/auth.schemas.ts`**

```ts
import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().min(1, 'validation.required').email('validation.email'),
  password: z.string().min(1, 'validation.passwordRequired'),
});

export const registerSchema = z.object({
  firstName: z.string().min(1, 'validation.required'),
  lastName: z.string().min(1, 'validation.required'),
  email: z.string().min(1, 'validation.required').email('validation.email'),
  password: z.string().min(8, 'validation.passwordMin'),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type RegisterValues = z.infer<typeof registerSchema>;
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- auth.schemas`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/schemas
git commit -m "feat(web): zod login/register schemas with i18n-keyed messages"
```

---

## Task 4: `tokenStorage.ts` — refresh token in localStorage

**Files:**
- Create: `apps/web/src/auth/tokenStorage.ts`
- Test: `apps/web/src/auth/tokenStorage.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from './tokenStorage';

describe('tokenStorage', () => {
  beforeEach(() => localStorage.clear());

  it('returns null when nothing is stored', () => {
    expect(getRefreshToken()).toBeNull();
  });

  it('round-trips a token', () => {
    setRefreshToken('abc');
    expect(getRefreshToken()).toBe('abc');
  });

  it('clears the token', () => {
    setRefreshToken('abc');
    clearRefreshToken();
    expect(getRefreshToken()).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- tokenStorage`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `apps/web/src/auth/tokenStorage.ts`**

```ts
const REFRESH_TOKEN_KEY = 'cr_refresh_token';

export const getRefreshToken = (): string | null => localStorage.getItem(REFRESH_TOKEN_KEY);

export const setRefreshToken = (token: string): void =>
  localStorage.setItem(REFRESH_TOKEN_KEY, token);

export const clearRefreshToken = (): void => localStorage.removeItem(REFRESH_TOKEN_KEY);
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- tokenStorage`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/auth/tokenStorage.ts apps/web/src/auth/tokenStorage.test.ts
git commit -m "feat(web): refresh-token localStorage helpers"
```

---

## Task 5: `apiClient.ts` — the only HTTP surface (refresh-on-401)

**Files:**
- Create: `apps/web/src/lib/apiClient.ts`
- Test: `apps/web/src/lib/apiClient.test.ts`

Behavior: injects `Authorization: Bearer <accessToken>` when `auth` is set; on a `401` for an authed request it performs **one** silent `/auth/refresh` then retries; if refresh fails it clears the session (access token + stored refresh token) and invokes the `onSessionExpired` callback. Network/parse failures map to `NETWORK_ERROR` / `UNKNOWN`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  apiClient,
  setAccessToken,
  setOnSessionExpired,
  getAccessToken,
} from './apiClient';
import { getRefreshToken, setRefreshToken } from '../auth/tokenStorage';

const jsonRes = (status: number, body: unknown): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response;

describe('apiClient', () => {
  beforeEach(() => {
    localStorage.clear();
    setAccessToken(null);
    setOnSessionExpired(null);
    vi.restoreAllMocks();
  });

  it('returns data on success and sends the bearer token when auth=true', async () => {
    setAccessToken('access-1');
    const fetchMock = vi.fn().mockResolvedValue(jsonRes(200, { data: { user: { id: 'u1' } } }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.get<{ user: { id: string } }>('/auth/me', { auth: true });

    expect(res).toEqual({ data: { user: { id: 'u1' } } });
    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    expect(headers.Authorization).toBe('Bearer access-1');
  });

  it('maps an error envelope to { error }', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonRes(401, { error: { code: 'INVALID_CREDENTIALS', message: 'no' } })),
    );
    const res = await apiClient.post('/auth/login', { email: 'a', password: 'b' });
    expect(res).toEqual({ error: { code: 'INVALID_CREDENTIALS', message: 'no' } });
  });

  it('refreshes once on a 401 then retries the original request', async () => {
    setAccessToken('stale');
    setRefreshToken('refresh-1');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonRes(401, { error: { code: 'INVALID_TOKEN', message: 'x' } })) // original
      .mockResolvedValueOnce(jsonRes(200, { data: { accessToken: 'fresh', refreshToken: 'refresh-2' } })) // refresh
      .mockResolvedValueOnce(jsonRes(200, { data: { user: { id: 'u1' } } })); // retry
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.get<{ user: { id: string } }>('/auth/me', { auth: true });

    expect(res).toEqual({ data: { user: { id: 'u1' } } });
    expect(getAccessToken()).toBe('fresh');
    expect(getRefreshToken()).toBe('refresh-2');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('clears the session and calls onSessionExpired when refresh fails', async () => {
    setAccessToken('stale');
    setRefreshToken('refresh-1');
    const onExpired = vi.fn();
    setOnSessionExpired(onExpired);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonRes(401, { error: { code: 'INVALID_TOKEN', message: 'x' } })) // original
      .mockResolvedValueOnce(jsonRes(401, { error: { code: 'INVALID_TOKEN', message: 'x' } })); // refresh fails
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiClient.get('/auth/me', { auth: true });

    expect('error' in res).toBe(true);
    expect(onExpired).toHaveBeenCalledOnce();
    expect(getAccessToken()).toBeNull();
    expect(getRefreshToken()).toBeNull();
  });

  it('maps a thrown fetch to NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')));
    const res = await apiClient.post('/auth/login', {});
    expect(res).toEqual({ error: { code: 'NETWORK_ERROR', message: expect.any(String) } });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- apiClient`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `apps/web/src/lib/apiClient.ts`**

```ts
import type { ApiError, ErrorCode } from '@car-rental/shared-types';
import { config } from '../config';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from '../auth/tokenStorage';

export type ClientErrorCode = ErrorCode | 'NETWORK_ERROR' | 'UNKNOWN';
export type ApiResult<T> = { data: T } | { error: { code: ClientErrorCode; message: string } };

let accessToken: string | null = null;
let onSessionExpired: (() => void) | null = null;

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};
export const getAccessToken = (): string | null => accessToken;
export const setOnSessionExpired = (cb: (() => void) | null): void => {
  onSessionExpired = cb;
};

type Method = 'GET' | 'POST';

const rawFetch = (method: Method, path: string, body: unknown, auth: boolean): Promise<Response> => {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (auth && accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(`${config.apiBaseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
};

const endSession = (): void => {
  accessToken = null;
  clearRefreshToken();
  onSessionExpired?.();
};

const tryRefresh = async (): Promise<boolean> => {
  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    endSession();
    return false;
  }
  let res: Response;
  try {
    res = await rawFetch('POST', '/auth/refresh', { refreshToken }, false);
  } catch {
    return false;
  }
  if (!res.ok) {
    endSession();
    return false;
  }
  const json = (await res.json()) as { data: { accessToken: string; refreshToken: string } };
  accessToken = json.data.accessToken;
  setRefreshToken(json.data.refreshToken);
  return true;
};

const parse = async <T>(res: Response): Promise<ApiResult<T>> => {
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    json = undefined;
  }
  if (res.ok && json && typeof json === 'object' && 'data' in json) {
    return { data: (json as { data: T }).data };
  }
  if (json && typeof json === 'object' && 'error' in json) {
    const err = (json as ApiError).error;
    return { error: { code: err.code, message: err.message } };
  }
  return { error: { code: 'UNKNOWN', message: 'Unexpected response' } };
};

const send = async <T>(
  method: Method,
  path: string,
  body: unknown,
  auth: boolean,
  allowRefresh: boolean,
): Promise<ApiResult<T>> => {
  let res: Response;
  try {
    res = await rawFetch(method, path, body, auth);
  } catch {
    return { error: { code: 'NETWORK_ERROR', message: 'Network error' } };
  }
  if (res.status === 401 && auth && allowRefresh) {
    const refreshed = await tryRefresh();
    if (refreshed) return send<T>(method, path, body, true, false);
    return { error: { code: 'INVALID_TOKEN' as ErrorCode, message: 'Session expired' } };
  }
  return parse<T>(res);
};

export const apiClient = {
  get: <T>(path: string, opts?: { auth?: boolean }): Promise<ApiResult<T>> =>
    send<T>('GET', path, undefined, opts?.auth ?? false, true),
  post: <T>(path: string, body: unknown, opts?: { auth?: boolean }): Promise<ApiResult<T>> =>
    send<T>('POST', path, body, opts?.auth ?? false, true),
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- apiClient`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/lib/apiClient.ts apps/web/src/lib/apiClient.test.ts
git commit -m "feat(web): apiClient HTTP wrapper with refresh-on-401"
```

---

## Task 6: i18n setup (en + ar) and direction handling

**Files:**
- Create: `apps/web/src/i18n/en.json`, `apps/web/src/i18n/ar.json`, `apps/web/src/i18n/index.ts`

No unit test for the JSON resources themselves; `LanguageToggle` (Task 8) tests `applyDirection`. Verification here is a typecheck.

- [ ] **Step 1: Create `apps/web/src/i18n/en.json`**

```json
{
  "app": { "title": "Demo Rentals", "tagline": "Manage your fleet, bookings, and handovers." },
  "lang": { "en": "EN", "ar": "ع" },
  "login": {
    "heading": "Sign in",
    "email": "Email",
    "password": "Password",
    "submit": "Sign in",
    "noAccount": "Don't have an account?",
    "registerLink": "Create one"
  },
  "register": {
    "heading": "Create account",
    "firstName": "First name",
    "lastName": "Last name",
    "email": "Email",
    "password": "Password",
    "submit": "Create account",
    "haveAccount": "Already have an account?",
    "loginLink": "Sign in"
  },
  "signedIn": { "as": "Signed in as {{name}}", "logout": "Log out" },
  "validation": {
    "required": "This field is required",
    "email": "Enter a valid email address",
    "passwordRequired": "Password is required",
    "passwordMin": "Password must be at least 8 characters"
  },
  "errors": {
    "INVALID_CREDENTIALS": "Invalid email or password.",
    "EMAIL_ALREADY_REGISTERED": "That email is already registered.",
    "VALIDATION_ERROR": "Please check the form and try again.",
    "INVALID_TOKEN": "Your session has expired. Please sign in again.",
    "USER_NOT_FOUND": "Account not found.",
    "NETWORK_ERROR": "Couldn't reach the server. Check your connection.",
    "UNKNOWN": "Something went wrong. Please try again."
  }
}
```

- [ ] **Step 2: Create `apps/web/src/i18n/ar.json`**

```json
{
  "app": { "title": "ديمو لتأجير السيارات", "tagline": "أدِر أسطولك وحجوزاتك وعمليات التسليم." },
  "lang": { "en": "EN", "ar": "ع" },
  "login": {
    "heading": "تسجيل الدخول",
    "email": "البريد الإلكتروني",
    "password": "كلمة المرور",
    "submit": "تسجيل الدخول",
    "noAccount": "ليس لديك حساب؟",
    "registerLink": "أنشئ حسابًا"
  },
  "register": {
    "heading": "إنشاء حساب",
    "firstName": "الاسم الأول",
    "lastName": "اسم العائلة",
    "email": "البريد الإلكتروني",
    "password": "كلمة المرور",
    "submit": "إنشاء حساب",
    "haveAccount": "لديك حساب بالفعل؟",
    "loginLink": "تسجيل الدخول"
  },
  "signedIn": { "as": "مسجّل الدخول باسم {{name}}", "logout": "تسجيل الخروج" },
  "validation": {
    "required": "هذا الحقل مطلوب",
    "email": "أدخل بريدًا إلكترونيًا صحيحًا",
    "passwordRequired": "كلمة المرور مطلوبة",
    "passwordMin": "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل"
  },
  "errors": {
    "INVALID_CREDENTIALS": "البريد الإلكتروني أو كلمة المرور غير صحيحة.",
    "EMAIL_ALREADY_REGISTERED": "هذا البريد الإلكتروني مسجَّل بالفعل.",
    "VALIDATION_ERROR": "يرجى التحقق من النموذج والمحاولة مرة أخرى.",
    "INVALID_TOKEN": "انتهت جلستك. يرجى تسجيل الدخول مرة أخرى.",
    "USER_NOT_FOUND": "الحساب غير موجود.",
    "NETWORK_ERROR": "تعذّر الوصول إلى الخادم. تحقق من اتصالك.",
    "UNKNOWN": "حدث خطأ ما. يرجى المحاولة مرة أخرى."
  }
}
```

- [ ] **Step 3: Create `apps/web/src/i18n/index.ts`**

```ts
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './en.json';
import ar from './ar.json';

export const LANGUAGE_STORAGE_KEY = 'cr_lang';

const stored =
  typeof localStorage !== 'undefined' ? localStorage.getItem(LANGUAGE_STORAGE_KEY) : null;
const initialLang = stored === 'ar' || stored === 'en' ? stored : 'en';

export const applyDirection = (lng: string): void => {
  document.documentElement.dir = lng === 'ar' ? 'rtl' : 'ltr';
  document.documentElement.lang = lng;
};

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, ar: { translation: ar } },
  lng: initialLang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
});

applyDirection(initialLang);

export default i18n;
```

- [ ] **Step 4: Verify typecheck**

Run: `npm -w @car-rental/web run typecheck`
Expected: PASS (no errors; `resolveJsonModule` lets the JSON import typecheck).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/i18n
git commit -m "feat(web): i18next setup with en/ar resources and dir handling"
```

---

## Task 7: `AuthContext` + `useAuth`

**Files:**
- Create: `apps/web/src/auth/AuthContext.tsx`, `apps/web/src/auth/useAuth.ts`
- Test: `apps/web/src/auth/AuthContext.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AuthProvider } from './AuthContext';
import { useAuth } from './useAuth';
import { setRefreshToken, getRefreshToken } from './tokenStorage';

vi.mock('../lib/apiClient', () => ({
  apiClient: { post: vi.fn(), get: vi.fn() },
  setAccessToken: vi.fn(),
  setOnSessionExpired: vi.fn(),
}));

import { apiClient } from '../lib/apiClient';

const loginData = {
  accessToken: 'a1',
  refreshToken: 'r1',
  user: { id: 'u1', email: 'o@demo.test', firstName: 'Demo', lastName: 'Owner', userType: 'staff', providerId: 'p1' },
};

function Harness() {
  const { status, user, login, logout } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="name">{user ? `${user.firstName} ${user.lastName}` : '-'}</span>
      <button onClick={() => void login('o@demo.test', 'pw')}>login</button>
      <button onClick={() => void logout()}>logout</button>
    </div>
  );
}

const renderHarness = () => render(<AuthProvider><Harness /></AuthProvider>);

describe('AuthContext', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(apiClient.post).mockReset();
    vi.mocked(apiClient.get).mockReset();
  });

  it('boots to unauthenticated when no refresh token is stored', async () => {
    renderHarness();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
  });

  it('login stores the refresh token, sets the user, and becomes authenticated', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: loginData });
    renderHarness();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));

    await userEvent.click(screen.getByText('login'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('name')).toHaveTextContent('Demo Owner');
    expect(getRefreshToken()).toBe('r1');
  });

  it('logout clears the token and returns to unauthenticated', async () => {
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: loginData }); // login
    renderHarness();
    await userEvent.click(screen.getByText('login'));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));

    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { ok: true } }); // logout
    await userEvent.click(screen.getByText('logout'));

    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
    expect(getRefreshToken()).toBeNull();
  });

  it('boot refresh authenticates when a refresh token exists', async () => {
    setRefreshToken('r0');
    vi.mocked(apiClient.post).mockResolvedValueOnce({ data: { accessToken: 'a2', refreshToken: 'r2' } }); // refresh
    vi.mocked(apiClient.get).mockResolvedValueOnce({ data: { user: loginData.user } }); // me
    renderHarness();
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('name')).toHaveTextContent('Demo Owner');
    expect(getRefreshToken()).toBe('r2');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- AuthContext`
Expected: FAIL — modules not found.

- [ ] **Step 3: Create `apps/web/src/auth/AuthContext.tsx`**

```tsx
import { createContext, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { config } from '../config';
import { apiClient, setAccessToken, setOnSessionExpired } from '../lib/apiClient';
import { getRefreshToken, setRefreshToken, clearRefreshToken } from './tokenStorage';

export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  userType: 'staff' | 'customer';
  providerId: string;
}

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';
export type AuthResult = { ok: true } | { ok: false; code: string };

interface RegisterInput {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export interface AuthContextValue {
  user: User | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<AuthResult>;
  register: (input: RegisterInput) => Promise<AuthResult>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const login = useCallback(async (email: string, password: string): Promise<AuthResult> => {
    const res = await apiClient.post<{ accessToken: string; refreshToken: string; user: User }>(
      '/auth/login',
      { providerId: config.providerId, email, password },
    );
    if ('error' in res) return { ok: false, code: res.error.code };
    setAccessToken(res.data.accessToken);
    setRefreshToken(res.data.refreshToken);
    setUser(res.data.user);
    setStatus('authenticated');
    return { ok: true };
  }, []);

  const register = useCallback(
    async (input: RegisterInput): Promise<AuthResult> => {
      const res = await apiClient.post<{ userId: string }>('/auth/register', {
        providerId: config.providerId,
        role: 'staff',
        firstName: input.firstName,
        lastName: input.lastName,
        email: input.email,
        password: input.password,
      });
      if ('error' in res) return { ok: false, code: res.error.code };
      return login(input.email, input.password);
    },
    [login],
  );

  const logout = useCallback(async (): Promise<void> => {
    await apiClient.post('/auth/logout', {}, { auth: true });
    setAccessToken(null);
    clearRefreshToken();
    setUser(null);
    setStatus('unauthenticated');
  }, []);

  useEffect(() => {
    setOnSessionExpired(() => {
      setUser(null);
      setStatus('unauthenticated');
    });
    return () => setOnSessionExpired(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const boot = async (): Promise<void> => {
      const refreshToken = getRefreshToken();
      if (!refreshToken) {
        if (!cancelled) setStatus('unauthenticated');
        return;
      }
      const refreshed = await apiClient.post<{ accessToken: string; refreshToken: string }>(
        '/auth/refresh',
        { refreshToken },
      );
      if ('error' in refreshed) {
        clearRefreshToken();
        if (!cancelled) setStatus('unauthenticated');
        return;
      }
      setAccessToken(refreshed.data.accessToken);
      setRefreshToken(refreshed.data.refreshToken);
      const me = await apiClient.get<{ user: User }>('/auth/me', { auth: true });
      if ('error' in me) {
        setAccessToken(null);
        clearRefreshToken();
        if (!cancelled) setStatus('unauthenticated');
        return;
      }
      if (!cancelled) {
        setUser(me.data.user);
        setStatus('authenticated');
      }
    };
    void boot();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <AuthContext.Provider value={{ user, status, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
```

- [ ] **Step 4: Create `apps/web/src/auth/useAuth.ts`**

```ts
import { useContext } from 'react';
import { AuthContext } from './AuthContext';
import type { AuthContextValue } from './AuthContext';

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- AuthContext`
Expected: PASS (4 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/auth/AuthContext.tsx apps/web/src/auth/useAuth.ts apps/web/src/auth/AuthContext.test.tsx
git commit -m "feat(web): AuthContext session state + useAuth hook"
```

---

## Task 8: Shared components (Field, BrandPanel, AuthLayout, LanguageToggle)

**Files:**
- Create: `apps/web/src/components/Field.tsx` (+ `Field.module.css`)
- Create: `apps/web/src/components/BrandPanel.tsx` (+ `BrandPanel.module.css`)
- Create: `apps/web/src/components/AuthLayout.tsx` (+ `AuthLayout.module.css`)
- Create: `apps/web/src/components/LanguageToggle.tsx` (+ `LanguageToggle.module.css`)
- Test: `apps/web/src/components/LanguageToggle.test.tsx`

- [ ] **Step 1: Write the failing test (LanguageToggle)**

```tsx
import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '../i18n';
import { LanguageToggle } from './LanguageToggle';
import { LANGUAGE_STORAGE_KEY } from '../i18n';

describe('LanguageToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = 'en';
  });

  it('switches to Arabic: sets dir=rtl, lang=ar, and persists the choice', async () => {
    render(<LanguageToggle />);
    await userEvent.click(screen.getByTestId('lang-ar'));
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('ar');
  });

  it('switches back to English: sets dir=ltr', async () => {
    render(<LanguageToggle />);
    await userEvent.click(screen.getByTestId('lang-ar'));
    await userEvent.click(screen.getByTestId('lang-en'));
    expect(document.documentElement.dir).toBe('ltr');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- LanguageToggle`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `apps/web/src/components/LanguageToggle.tsx`**

```tsx
import { useTranslation } from 'react-i18next';
import i18n, { applyDirection, LANGUAGE_STORAGE_KEY } from '../i18n';
import styles from './LanguageToggle.module.css';

export function LanguageToggle() {
  const { t } = useTranslation();
  const change = (lng: 'en' | 'ar'): void => {
    void i18n.changeLanguage(lng);
    applyDirection(lng);
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
  };
  return (
    <div className={styles.toggle}>
      <button type="button" data-testid="lang-en" onClick={() => change('en')}>
        {t('lang.en')}
      </button>
      <button type="button" data-testid="lang-ar" onClick={() => change('ar')}>
        {t('lang.ar')}
      </button>
    </div>
  );
}
```

- [ ] **Step 4: Create `apps/web/src/components/LanguageToggle.module.css`**

```css
.toggle {
  display: inline-flex;
  gap: 0.25rem;
}
.toggle button {
  border: 1px solid var(--cr-border, #cbd5e1);
  background: transparent;
  padding: 0.25rem 0.5rem;
  border-radius: 0.375rem;
  cursor: pointer;
}
```

- [ ] **Step 5: Create `apps/web/src/components/Field.tsx`**

```tsx
import type { ChangeEvent } from 'react';
import styles from './Field.module.css';

interface FieldProps {
  id: string;
  label: string;
  type?: 'text' | 'email' | 'password';
  value: string;
  onChange: (value: string) => void;
  error?: string;
  testId: string;
  autoComplete?: string;
}

export function Field({ id, label, type = 'text', value, onChange, error, testId, autoComplete }: FieldProps) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        autoComplete={autoComplete}
        data-testid={testId}
        aria-invalid={error ? true : undefined}
        className={styles.input}
        onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      />
      {error ? (
        <p className={styles.error} data-testid={`${testId}-error`}>
          {error}
        </p>
      ) : null}
    </div>
  );
}
```

- [ ] **Step 6: Create `apps/web/src/components/Field.module.css`**

```css
.field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-block-end: 1rem;
}
.label {
  font-size: 0.875rem;
  font-weight: 600;
}
.input {
  padding: 0.625rem 0.75rem;
  border: 1px solid var(--cr-border, #cbd5e1);
  border-radius: 0.5rem;
  font-size: 1rem;
}
.input:focus {
  outline: 2px solid var(--cr-accent, #2563eb);
  outline-offset: 1px;
}
.error {
  color: #dc2626;
  font-size: 0.8125rem;
  margin: 0;
}
```

- [ ] **Step 7: Create `apps/web/src/components/BrandPanel.tsx`**

```tsx
import { useTranslation } from 'react-i18next';
import styles from './BrandPanel.module.css';

export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <aside className={styles.panel} aria-hidden="true">
      <div className={styles.overlay}>
        <h1 className={styles.title}>{t('app.title')}</h1>
        <p className={styles.tagline}>{t('app.tagline')}</p>
      </div>
    </aside>
  );
}
```

- [ ] **Step 8: Create `apps/web/src/components/BrandPanel.module.css`**

A CSS gradient stands in for the car photo (no binary asset needed for this slice; swap `background` for a real image later).

```css
.panel {
  position: relative;
  display: flex;
  align-items: flex-end;
  min-block-size: 100%;
  padding: 2.5rem;
  color: #fff;
  background:
    linear-gradient(135deg, rgba(37, 99, 235, 0.85), rgba(15, 23, 42, 0.85)),
    radial-gradient(circle at 30% 30%, #3b82f6, #0f172a);
}
.overlay {
  max-inline-size: 24rem;
}
.title {
  font-size: 2rem;
  margin: 0 0 0.5rem;
}
.tagline {
  font-size: 1.125rem;
  margin: 0;
  opacity: 0.9;
}
```

- [ ] **Step 9: Create `apps/web/src/components/AuthLayout.tsx`**

```tsx
import type { ReactNode } from 'react';
import { BrandPanel } from './BrandPanel';
import { LanguageToggle } from './LanguageToggle';
import styles from './AuthLayout.module.css';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.split}>
      <BrandPanel />
      <main className={styles.formArea}>
        <div className={styles.toggleRow}>
          <LanguageToggle />
        </div>
        <div className={styles.formInner}>{children}</div>
      </main>
    </div>
  );
}
```

- [ ] **Step 10: Create `apps/web/src/components/AuthLayout.module.css`**

```css
.split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  min-block-size: 100vh;
}
.formArea {
  display: flex;
  flex-direction: column;
  padding: 2rem;
}
.toggleRow {
  display: flex;
  justify-content: flex-end;
}
.formInner {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: center;
  max-inline-size: 22rem;
  margin-inline: auto;
  inline-size: 100%;
}
@media (max-width: 720px) {
  .split {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 11: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- LanguageToggle`
Expected: PASS (2 tests).

- [ ] **Step 12: Commit**

```bash
git add apps/web/src/components
git commit -m "feat(web): Field, BrandPanel, AuthLayout, LanguageToggle components"
```

---

## Task 9: `SignedIn` component + `LoginPage`

**Files:**
- Create: `apps/web/src/components/SignedIn.tsx`
- Create: `apps/web/src/pages/LoginPage.tsx` (+ `LoginPage.module.css`)
- Test: `apps/web/src/pages/LoginPage.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { LoginPage } from './LoginPage';

const login = vi.fn();
let mockStatus = 'unauthenticated';
const mockUser: unknown = null;

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({ status: mockStatus, user: mockUser, login, register: vi.fn(), logout: vi.fn() }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <LoginPage />
    </MemoryRouter>,
  );

describe('LoginPage', () => {
  beforeEach(() => {
    login.mockReset();
    mockStatus = 'unauthenticated';
  });

  it('shows a validation error for a bad email and does not call login', async () => {
    renderPage();
    await userEvent.type(screen.getByTestId('login-email'), 'not-an-email');
    await userEvent.type(screen.getByTestId('login-password'), 'secret');
    await userEvent.click(screen.getByTestId('login-submit'));
    expect(screen.getByTestId('login-email-error')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('shows a form-level error when login returns INVALID_CREDENTIALS', async () => {
    login.mockResolvedValue({ ok: false, code: 'INVALID_CREDENTIALS' });
    renderPage();
    await userEvent.type(screen.getByTestId('login-email'), 'o@demo.test');
    await userEvent.type(screen.getByTestId('login-password'), 'wrong');
    await userEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() =>
      expect(screen.getByTestId('login-error')).toHaveTextContent('Invalid email or password.'),
    );
  });

  it('calls login with the entered credentials when valid', async () => {
    login.mockResolvedValue({ ok: true });
    renderPage();
    await userEvent.type(screen.getByTestId('login-email'), 'o@demo.test');
    await userEvent.type(screen.getByTestId('login-password'), 'Passw0rd!');
    await userEvent.click(screen.getByTestId('login-submit'));
    await waitFor(() => expect(login).toHaveBeenCalledWith('o@demo.test', 'Passw0rd!'));
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- LoginPage`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `apps/web/src/components/SignedIn.tsx`**

```tsx
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/useAuth';
import { AuthLayout } from './AuthLayout';

export function SignedIn() {
  const { t } = useTranslation();
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <AuthLayout>
      <div data-testid="signed-in">
        <p data-testid="signed-in-name">
          {t('signedIn.as', { name: `${user.firstName} ${user.lastName}` })}
        </p>
        <button type="button" data-testid="logout-button" onClick={() => void logout()}>
          {t('signedIn.logout')}
        </button>
      </div>
    </AuthLayout>
  );
}
```

- [ ] **Step 4: Create `apps/web/src/pages/LoginPage.tsx`**

```tsx
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { loginSchema } from '../schemas/auth.schemas';
import { Field } from '../components/Field';
import { AuthLayout } from '../components/AuthLayout';
import { SignedIn } from '../components/SignedIn';
import styles from './LoginPage.module.css';

export function LoginPage() {
  const { t } = useTranslation();
  const { status, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return <div data-testid="loading" className={styles.loading} />;
  }
  if (status === 'authenticated') {
    return <SignedIn />;
  }

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!errs[key]) errs[key] = t(issue.message);
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    const res = await login(email, password);
    setSubmitting(false);
    if (!res.ok) setFormError(t(`errors.${res.code}`, { defaultValue: t('errors.UNKNOWN') }));
  };

  return (
    <AuthLayout>
      <h2 className={styles.heading}>{t('login.heading')}</h2>
      <form onSubmit={onSubmit} noValidate>
        <Field
          id="login-email"
          testId="login-email"
          type="email"
          autoComplete="email"
          label={t('login.email')}
          value={email}
          onChange={setEmail}
          error={fieldErrors.email}
        />
        <Field
          id="login-password"
          testId="login-password"
          type="password"
          autoComplete="current-password"
          label={t('login.password')}
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
        />
        {formError ? (
          <p className={styles.formError} data-testid="login-error" role="alert">
            {formError}
          </p>
        ) : null}
        <button type="submit" data-testid="login-submit" disabled={submitting} className={styles.submit}>
          {t('login.submit')}
        </button>
      </form>
      <p className={styles.alt}>
        {t('login.noAccount')}{' '}
        <Link to="/register" data-testid="link-to-register">
          {t('login.registerLink')}
        </Link>
      </p>
    </AuthLayout>
  );
}
```

- [ ] **Step 5: Create `apps/web/src/pages/LoginPage.module.css`**

```css
.heading {
  font-size: 1.5rem;
  margin-block-end: 1.5rem;
}
.submit {
  inline-size: 100%;
  padding: 0.75rem;
  border: none;
  border-radius: 0.5rem;
  background: var(--cr-accent, #2563eb);
  color: #fff;
  font-size: 1rem;
  cursor: pointer;
}
.submit:disabled {
  opacity: 0.6;
  cursor: progress;
}
.formError {
  color: #dc2626;
  font-size: 0.875rem;
  margin-block: 0 1rem;
}
.alt {
  margin-block-start: 1.5rem;
  font-size: 0.875rem;
}
.loading {
  min-block-size: 100vh;
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- LoginPage`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/components/SignedIn.tsx apps/web/src/pages/LoginPage.tsx apps/web/src/pages/LoginPage.module.css apps/web/src/pages/LoginPage.test.tsx
git commit -m "feat(web): LoginPage + SignedIn confirmation"
```

---

## Task 10: `RegisterPage`

**Files:**
- Create: `apps/web/src/pages/RegisterPage.tsx` (+ `RegisterPage.module.css`)
- Test: `apps/web/src/pages/RegisterPage.test.tsx`

- [ ] **Step 1: Write the failing test**

```tsx
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import '../i18n';
import { RegisterPage } from './RegisterPage';

const register = vi.fn();
let mockStatus = 'unauthenticated';

vi.mock('../auth/useAuth', () => ({
  useAuth: () => ({ status: mockStatus, user: null, login: vi.fn(), register, logout: vi.fn() }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );

const fill = async () => {
  await userEvent.type(screen.getByTestId('register-firstName'), 'Demo');
  await userEvent.type(screen.getByTestId('register-lastName'), 'Owner');
  await userEvent.type(screen.getByTestId('register-email'), 'new@demo.test');
  await userEvent.type(screen.getByTestId('register-password'), 'Passw0rd!');
};

describe('RegisterPage', () => {
  beforeEach(() => {
    register.mockReset();
    mockStatus = 'unauthenticated';
  });

  it('shows a password-length error and does not call register', async () => {
    renderPage();
    await userEvent.type(screen.getByTestId('register-firstName'), 'Demo');
    await userEvent.type(screen.getByTestId('register-lastName'), 'Owner');
    await userEvent.type(screen.getByTestId('register-email'), 'new@demo.test');
    await userEvent.type(screen.getByTestId('register-password'), 'short');
    await userEvent.click(screen.getByTestId('register-submit'));
    expect(screen.getByTestId('register-password-error')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('shows a form-level error on duplicate email', async () => {
    register.mockResolvedValue({ ok: false, code: 'EMAIL_ALREADY_REGISTERED' });
    renderPage();
    await fill();
    await userEvent.click(screen.getByTestId('register-submit'));
    await waitFor(() =>
      expect(screen.getByTestId('register-error')).toHaveTextContent('That email is already registered.'),
    );
  });

  it('calls register with the form values when valid', async () => {
    register.mockResolvedValue({ ok: true });
    renderPage();
    await fill();
    await userEvent.click(screen.getByTestId('register-submit'));
    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({
        firstName: 'Demo',
        lastName: 'Owner',
        email: 'new@demo.test',
        password: 'Passw0rd!',
      }),
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm -w @car-rental/web run test -- RegisterPage`
Expected: FAIL — module not found.

- [ ] **Step 3: Create `apps/web/src/pages/RegisterPage.tsx`**

```tsx
import { useState } from 'react';
import type { FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import { registerSchema } from '../schemas/auth.schemas';
import { Field } from '../components/Field';
import { AuthLayout } from '../components/AuthLayout';
import { SignedIn } from '../components/SignedIn';
import styles from './RegisterPage.module.css';

export function RegisterPage() {
  const { t } = useTranslation();
  const { status, register } = useAuth();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') {
    return <div data-testid="loading" className={styles.loading} />;
  }
  if (status === 'authenticated') {
    return <SignedIn />;
  }

  const onSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    setFormError(null);
    const values = { firstName, lastName, email, password };
    const parsed = registerSchema.safeParse(values);
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        if (!errs[key]) errs[key] = t(issue.message);
      }
      setFieldErrors(errs);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    const res = await register(values);
    setSubmitting(false);
    if (!res.ok) setFormError(t(`errors.${res.code}`, { defaultValue: t('errors.UNKNOWN') }));
  };

  return (
    <AuthLayout>
      <h2 className={styles.heading}>{t('register.heading')}</h2>
      <form onSubmit={onSubmit} noValidate>
        <Field
          id="register-firstName"
          testId="register-firstName"
          label={t('register.firstName')}
          autoComplete="given-name"
          value={firstName}
          onChange={setFirstName}
          error={fieldErrors.firstName}
        />
        <Field
          id="register-lastName"
          testId="register-lastName"
          label={t('register.lastName')}
          autoComplete="family-name"
          value={lastName}
          onChange={setLastName}
          error={fieldErrors.lastName}
        />
        <Field
          id="register-email"
          testId="register-email"
          type="email"
          autoComplete="email"
          label={t('register.email')}
          value={email}
          onChange={setEmail}
          error={fieldErrors.email}
        />
        <Field
          id="register-password"
          testId="register-password"
          type="password"
          autoComplete="new-password"
          label={t('register.password')}
          value={password}
          onChange={setPassword}
          error={fieldErrors.password}
        />
        {formError ? (
          <p className={styles.formError} data-testid="register-error" role="alert">
            {formError}
          </p>
        ) : null}
        <button type="submit" data-testid="register-submit" disabled={submitting} className={styles.submit}>
          {t('register.submit')}
        </button>
      </form>
      <p className={styles.alt}>
        {t('register.haveAccount')}{' '}
        <Link to="/login" data-testid="link-to-login">
          {t('register.loginLink')}
        </Link>
      </p>
    </AuthLayout>
  );
}
```

- [ ] **Step 4: Create `apps/web/src/pages/RegisterPage.module.css`**

```css
.heading {
  font-size: 1.5rem;
  margin-block-end: 1.5rem;
}
.submit {
  inline-size: 100%;
  padding: 0.75rem;
  border: none;
  border-radius: 0.5rem;
  background: var(--cr-accent, #2563eb);
  color: #fff;
  font-size: 1rem;
  cursor: pointer;
}
.submit:disabled {
  opacity: 0.6;
  cursor: progress;
}
.formError {
  color: #dc2626;
  font-size: 0.875rem;
  margin-block: 0 1rem;
}
.alt {
  margin-block-start: 1.5rem;
  font-size: 0.875rem;
}
.loading {
  min-block-size: 100vh;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm -w @car-rental/web run test -- RegisterPage`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/pages/RegisterPage.tsx apps/web/src/pages/RegisterPage.module.css apps/web/src/pages/RegisterPage.test.tsx
git commit -m "feat(web): RegisterPage with register→auto-login"
```

---

## Task 11: Wire routes + providers (`App.tsx`, `main.tsx`)

**Files:**
- Modify: `apps/web/src/App.tsx` (replace Task 1 placeholder)
- Modify: `apps/web/src/main.tsx` (replace Task 1 placeholder)
- Create: `apps/web/src/index.css`

- [ ] **Step 1: Replace `apps/web/src/App.tsx`**

```tsx
import { Routes, Route, Navigate } from 'react-router-dom';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
```

- [ ] **Step 2: Create `apps/web/src/index.css`**

```css
:root {
  --cr-accent: #2563eb;
  --cr-border: #cbd5e1;
}
* {
  box-sizing: border-box;
}
html,
body,
#root {
  margin: 0;
  block-size: 100%;
}
body {
  font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
  color: #0f172a;
}
```

- [ ] **Step 3: Replace `apps/web/src/main.tsx`**

```tsx
import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import i18n from './i18n';
import { AuthProvider } from './auth/AuthContext';
import { App } from './App';
import './index.css';

const queryClient = new QueryClient();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <AuthProvider>
            <App />
          </AuthProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </I18nextProvider>
  </React.StrictMode>,
);
```

> Note: auth flows go through `AuthContext` + `apiClient`; the `QueryClientProvider` is wired now (per the spec's "React Query as the single data layer") for the data slices that follow — this slice adds no queries.

- [ ] **Step 4: Verify typecheck, lint, unit tests, and build all pass**

Run: `npm -w @car-rental/web run typecheck && npm -w @car-rental/web run lint && npm -w @car-rental/web run test && npm -w @car-rental/web run build`
Expected: typecheck clean, ESLint 0 warnings, all unit tests green, `vite build` succeeds.

- [ ] **Step 5: Format**

Run: `npm run format`
Expected: Prettier writes any formatting fixes across `apps/web`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/App.tsx apps/web/src/main.tsx apps/web/src/index.css
git commit -m "feat(web): wire routes and app providers (router, query, i18n, auth)"
```

---

## Task 12: Playwright e2e + final verification

**Files:**
- Create: `apps/web/playwright.config.ts`
- Create: `apps/web/tests/login.spec.ts`, `apps/web/tests/register.spec.ts`, `apps/web/tests/rtl.spec.ts`

**Preconditions (confirm exact URL/credentials with the user before running — `CLAUDE.md §16`):**
1. Auth API running: from repo root `npm -w @car-rental/auth run migrate && npm -w @car-rental/auth run seed && npm -w @car-rental/auth run dev` (listens on `:4000`).
2. Read the seeded provider id: `psql car_rental -tAc "SELECT id FROM provider WHERE slug='demo'"` (or copy it from the seed script's stdout).
3. Create `apps/web/.env` from `.env.example` with `VITE_PROVIDER_ID=<that id>` and `VITE_API_BASE_URL=http://localhost:4000/api/v1`.
4. Vite dev server running: `npm -w @car-rental/web run dev` (listens on `:5173`).
5. Seeded login: `owner@demo.test` / `Passw0rd!`.

- [ ] **Step 1: Install the Playwright browser**

Run: `npm -w @car-rental/web exec playwright install chromium`
Expected: Chromium downloaded.

- [ ] **Step 2: Create `apps/web/playwright.config.ts`**

```ts
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  reporter: [['html', { open: 'never' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    headless: false,
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

- [ ] **Step 3: Confirm selectors with codegen (do NOT guess)**

Run: `npm -w @car-rental/web exec playwright codegen http://localhost:5173/login`
Confirm the recorder reports the `data-testid` selectors defined in Tasks 8–10 (`login-email`, `login-password`, `login-submit`, `login-error`, `signed-in-name`, `logout-button`, `lang-ar`, `link-to-register`, `register-*`). Use `getByTestId(...)` in the specs below.

- [ ] **Step 4: Create `apps/web/tests/login.spec.ts`**

```ts
import { test, expect } from '@playwright/test';

const EMAIL = 'owner@demo.test';
const PASSWORD = 'Passw0rd!';

test('login success shows the signed-in confirmation', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(EMAIL);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('signed-in-name')).toContainText('Demo Owner');
});

test('login with the wrong password shows an error and no session', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(EMAIL);
  await page.getByTestId('login-password').fill('wrong-password');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('login-error')).toContainText('Invalid email or password.');
  await expect(page.getByTestId('signed-in')).toHaveCount(0);
});

test('logout returns to the form and a reload stays logged out', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(EMAIL);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('signed-in-name')).toBeVisible();

  await page.getByTestId('logout-button').click();
  await expect(page.getByTestId('login-submit')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('login-submit')).toBeVisible();
});

test('reload while signed in keeps the session (silent refresh)', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('login-email').fill(EMAIL);
  await page.getByTestId('login-password').fill(PASSWORD);
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('signed-in-name')).toBeVisible();

  await page.reload();
  await expect(page.getByTestId('signed-in-name')).toContainText('Demo Owner');
});
```

- [ ] **Step 5: Create `apps/web/tests/register.spec.ts`**

```ts
import { test, expect } from '@playwright/test';

test('register a new staff user auto-logs in', async ({ page }) => {
  const email = `staff+${Date.now()}@demo.test`;
  await page.goto('/register');
  await page.getByTestId('register-firstName').fill('New');
  await page.getByTestId('register-lastName').fill('Staff');
  await page.getByTestId('register-email').fill(email);
  await page.getByTestId('register-password').fill('Passw0rd!');
  await page.getByTestId('register-submit').click();
  await expect(page.getByTestId('signed-in-name')).toContainText('New Staff');
});

test('register with an existing email shows a duplicate error', async ({ page }) => {
  await page.goto('/register');
  await page.getByTestId('register-firstName').fill('Demo');
  await page.getByTestId('register-lastName').fill('Owner');
  await page.getByTestId('register-email').fill('owner@demo.test');
  await page.getByTestId('register-password').fill('Passw0rd!');
  await page.getByTestId('register-submit').click();
  await expect(page.getByTestId('register-error')).toContainText('already registered');
});
```

- [ ] **Step 6: Create `apps/web/tests/rtl.spec.ts`**

```ts
import { test, expect } from '@playwright/test';

test('Arabic login: layout flips to RTL and the flow works', async ({ page }) => {
  await page.goto('/login');
  await page.getByTestId('lang-ar').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');

  await page.getByTestId('login-email').fill('owner@demo.test');
  await page.getByTestId('login-password').fill('Passw0rd!');
  await page.getByTestId('login-submit').click();
  await expect(page.getByTestId('signed-in-name')).toContainText('Demo Owner');
});
```

- [ ] **Step 7: Run the e2e suite (headed, HTML report)**

Run: `npm -w @car-rental/web run test:e2e`
Expected: all specs pass. Report findings honestly — if any fail, report them as failing with the Playwright output (`CLAUDE.md §12`).

- [ ] **Step 8: Serve the HTML report**

Run: `npm -w @car-rental/web exec playwright show-report`
Expected: report opens in the browser.

- [ ] **Step 9: Commit**

```bash
git add apps/web/playwright.config.ts apps/web/tests
git commit -m "test(web): playwright e2e for login, register, logout, RTL"
```

- [ ] **Step 10: Final whole-workspace verification**

Run from repo root: `npm run typecheck && npm run lint && npm run test`
Expected: the existing auth suite (19 tests) plus the new `apps/web` unit suite all pass; typecheck and lint clean across the monorepo.

---

## Self-Review

**Spec coverage:**
- §1 goal (login + register, session persistence, EN/LTR + AR/RTL, signed-in swap) → Tasks 9, 10, 7 (boot refresh), 8/12 (RTL). ✔
- §2 stack (React 18/TS strict/Vite, Router, Context, React Query provider, CSS Modules, Zod, i18next) → Tasks 1, 3, 6, 7, 8, 11. ✔
- §2 config (`VITE_API_BASE_URL`, `VITE_PROVIDER_ID`, `.env.example` committed / `.env` ignored) → Tasks 1, 2; `.env` covered by existing root `.gitignore`. ✔
- §3 components (apiClient, AuthContext, useAuth, tokenStorage, pages, BrandPanel, LanguageToggle, Field, schemas, i18n) → Tasks 3–11. ✔ (+ AuthLayout, SignedIn flagged as refinements).
- §4 auth data flow (login/register→auto-login/logout/boot silent refresh, access in memory + refresh in localStorage rotated) → Tasks 5, 7. ✔
- §5 error mapping by code, i18n keys, RTL via logical props + persisted lang → Tasks 5, 6, 8, 9, 10. ✔
- §6 testing (unit: schemas, AuthContext, apiClient refresh-on-401, LanguageToggle; e2e: login ±, register ±, logout, reload-stays-signed-in, one Arabic RTL; data-testid via codegen) → Tasks 3, 5, 7, 8, 12. ✔
- §7 DoD → Task 11 (typecheck/lint/test/build) + Task 12 (e2e, report). ✔

**Placeholder scan:** No TBD/TODO; every code/test step contains complete content. ✔

**Type consistency:** `ApiResult<T>` discriminant (`'error' in res`) used consistently in apiClient + AuthContext; `AuthResult` `{ ok }` shape consistent across context/pages/tests; `config.apiBaseUrl`/`config.providerId`, `getRefreshToken`/`setRefreshToken`/`clearRefreshToken`, `setAccessToken`/`getAccessToken`/`setOnSessionExpired`, `applyDirection`/`LANGUAGE_STORAGE_KEY`, `loginSchema`/`registerSchema`, and all `data-testid` values match between definition and use. ✔
