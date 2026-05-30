# Car Rental Platform

White-label, OTP-driven car rental platform. See `CLAUDE.md` for the project guide.

## Local dev (one command)

```bash
cp .env.example .env   # then fill secrets, or keep dev defaults
npm install
npm run dev
```

This starts Postgres (dev + test) in Docker, runs migrations, seeds a demo provider, and boots the auth service on `:4000`.

Demo login: `owner@demo.test` / `Passw0rd!`

## Test

```bash
npm test
```
