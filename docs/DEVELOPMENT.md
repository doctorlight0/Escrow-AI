# EscrowAI Development Guide

## Prerequisites

- **Node.js** `>= 18.0.0` and **npm** `>= 9.0.0`
- Optional for Soroban contract compilation/testing: **Rust**, **Cargo**, **rustfmt**, and **Stellar CLI** (`stellar`).

## Environment Configuration

Copy `.env.example` to `.env` if you want to customize ports or connect an external OpenAI-compatible AI provider:

```bash
cp .env.example .env
```

By default (with `.env` empty or `AI_PROVIDER=demo`), EscrowAI runs in **Demo Mode** using `MockDemoProvider` and an in-memory project store — no paid API key or PostgreSQL instance is required.

### Connecting a Real AI Provider

Set these server-side variables in `.env`:

```env
AI_PROVIDER=openai_compatible
AI_MODEL=gpt-4o-mini
AI_PROVIDER_API_KEY=your_key_here
AI_REQUEST_TIMEOUT_MS=30000
AI_MAX_TOKENS=2048
```

## PostgreSQL & Demo Mode

- **Demo Mode (default)**: When `DATABASE_URL` is unset, `apps/api` uses `InMemoryProjectRepository` with pre-seeded demo projects. Set `DEMO_MODE=false` in production to disable `POST /api/auth/demo`.
- **PostgreSQL Persistence**: When `DATABASE_URL` is set, `apps/api` uses `PostgresProjectRepository` (`pg`) and automatically applies [001_initial.sql](../apps/api/src/db/001_initial.sql), [002_project_jsonb.sql](../apps/api/src/db/002_project_jsonb.sql), and [003_consolidate_ownership.sql](../apps/api/src/db/003_consolidate_ownership.sql) with parameterized queries.
- **Production requirement**: Production mode (`NODE_ENV=production`) **requires** `DATABASE_URL`. The application will not silently fall back to in-memory storage in production. Set `DATABASE_URL` to a PostgreSQL connection string before starting in production.

### Authentication & Session Environment Variables

```env
# Session cookie security
SESSION_TTL_MS=86400000          # Session lifetime in ms (default: 24 hours)

# Login rate limiting
LOGIN_RATE_LIMIT_MAX_ATTEMPTS=5  # Max failed login attempts per window
LOGIN_RATE_LIMIT_WINDOW_MS=900000 # Window size in ms (default: 15 minutes)
LOGIN_RATE_LIMIT_BLOCK_MS=900000  # Block duration in ms (default: 15 minutes)
```

### Verification Container Images

Images are pinned to immutable SHA-256 digests by default. Override with digest-pinned references if needed:

```env
VERIFICATION_NODE_IMAGE=node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5
VERIFICATION_RUST_IMAGE=rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab
```

Floating tags (e.g. `node:20-bookworm`) are rejected. Verification fails closed if a non-digest-pinned image reference is configured.


## Workspace Commands

- `npm install` — Install all workspace dependencies.
- `npm run build` — Build all packages, API, and frontend production bundle.
- `npm run typecheck` — Run `tsc --noEmit` across all workspaces.
- `npm test` — Run Vitest unit, Supertest API, and React Testing Library tests.
- `npm run dev:api` — Start Express API on port `4000` with watch mode.
- `npm run dev:web` — Start Vite dev server on port `5173` (proxies `/api` to `4000`).
