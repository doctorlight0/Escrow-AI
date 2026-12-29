# EscrowAI — Setup Guide

**Date:** 2026-12-27  
**Project:** EscrowAI (AI-powered Stellar developer platform)

This guide covers installation, configuration, running, testing, and troubleshooting for EscrowAI.

---

## 1. Prerequisites

- **Node.js** `>= 18.0.0` (developed and tested on Node 22)
- **npm** `>= 9.0.0`
- **Docker** (required for the verification sandbox: TypeScript plugin compilation/tests and, when pre-cached, Soroban contract compilation)
- Optional for Soroban contract compilation/testing on the host: **Rust/Cargo** (>= 1.88 for soroban-sdk 22.0.0), `rustfmt`
- Optional: **PostgreSQL** `>= 14` for persistent storage (see §5)

EscrowAI is an npm workspaces monorepo:

```
apps/web         React + Vite frontend
apps/api         Express API
packages/project-spec, stellar-core, ai-engine, contract-generator,
plugin-generator, verification   shared libraries
```

---

## 2. Installation

```bash
cd escrow-ai
npm install
```

This installs all workspace dependencies (root + `apps/*` + `packages/*`).

---

## 3. Environment configuration

Copy the template and edit locally:

```bash
cp .env.example .env
```

**Do not commit `.env`.** It contains secrets if you fill in `AI_PROVIDER_API_KEY` or `DATABASE_URL`. The repository already ignores `.env` and keeps `.env.example`.

Key variables (see `.env.example` for the full annotated list):

| Variable | Default | Purpose |
|----------|---------|---------|
| `NODE_ENV` | `development` | `production` **requires** `DATABASE_URL` (no in-memory fallback) |
| `PORT` | `4000` | API listen port |
| `WEB_ORIGIN` | `http://localhost:5173` | CORS origin for the web app |
| `DEMO_MODE` | `true` | Set `false` to disable demo login in production |
| `DATABASE_URL` | (empty) | PostgreSQL connection string; empty = in-memory demo persistence |
| `AI_PROVIDER` | `demo` | `demo` (MockDemoProvider) or `openai_compatible` |
| `AI_MODEL` | `gpt-4o-mini` | Model for the OpenAI-compatible provider |
| `AI_PROVIDER_API_KEY` | (empty) | Required for `openai_compatible`; never commit |
| `AI_REQUEST_TIMEOUT_MS` | `30000` | AI request timeout |
| `AI_MAX_TOKENS` | `2048` | Max output tokens |
| `VERIFICATION_TIMEOUT_MS` | `45000` | Per-check sandbox timeout |
| `VERIFICATION_NODE_IMAGE` / `VERIFICATION_RUST_IMAGE` | digest-pinned | Sandbox images (must be SHA-256 pinned) |

Session cookies are HttpOnly (`SameSite=Strict` locally, `SameSite=None; Secure` when the Vercel frontend calls the Render API cross-site); CSRF (double-submit) is enforced on all state-changing authenticated requests.

---

## 4. Running in development (demo mode)

By default (no `DATABASE_URL`, `AI_PROVIDER=demo`) the app uses **in-memory demo persistence** and the **MockDemoProvider** — no paid API key or PostgreSQL required.

Terminal 1 — API (port 4000):

```bash
npm run dev:api
```

Terminal 2 — Web (port 5173, proxies `/api` to `:4000`):

```bash
npm run dev:web
```

- Web UI: http://localhost:5173
- API health: http://localhost:4000/api/health (should show `aiProvider.isDemo: true` and `databaseConfigured: false` in demo mode)

Use the **Continue in Demo Mode** button on the Auth page, or register/login with an email and password.

> If port 4000 is already occupied, identify the process before doing anything (e.g. `lsof -i :4000` or `ss -ltnp 'sport = :4000'`). Do not kill an unknown process automatically. Set a different `PORT` and update the web proxy accordingly.

---

## 5. PostgreSQL persistence (optional)

When `DATABASE_URL` is set, the API switches to `PostgresProjectRepository` and applies migrations `001_initial.sql`, `002_project_jsonb.sql`, and `003_consolidate_ownership.sql` automatically on first use. Production mode (`NODE_ENV=production`) refuses to start without `DATABASE_URL`.

### 5.1 Create the database and run migrations manually (optional; the API does this automatically)

```bash
# Create the database (as a superuser or a user with CREATEDB)
createdb escrowai
# or: psql -c "CREATE DATABASE escrowai;"

# Apply migrations explicitly (optional — the API runs them on init)
psql "$DATABASE_URL" -f apps/api/src/db/001_initial.sql
psql "$DATABASE_URL" -f apps/api/src/db/002_project_jsonb.sql
psql "$DATABASE_URL" -f apps/api/src/db/003_consolidate_ownership.sql
```

### 5.2 Set `DATABASE_URL` and restart the API

```bash
# Example (Unix socket, local trust):
DATABASE_URL="postgresql://YOUR_USER@/escrowai?host=/var/run/postgresql"
npm run dev:api
```

The `/api/health` response will show `databaseConfigured: true`.

### 5.3 Persistence behavior

- Projects, specifications, architecture plans, generated files, verification reports, conversations, and activities are stored in PostgreSQL (project row + JSONB columns, with a normalized `project_specifications` row).
- Records survive application restarts (verified by `tests/postgresPersistence.test.ts`).
- Ownership is enforced via `owner_id` (migration 003 consolidates the legacy `user_id`).
- In-memory demo mode remains available independently when `DATABASE_URL` is unset, including in production only if you run with `NODE_ENV=development`.

### 5.4 Docker images for the verification sandbox

The verification sandbox runs generated code in hardened, digest-pinned Docker containers (`--network=none`, `--read-only`, `--cap-drop=ALL`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, non-root, no-new-privileges). Ensure Docker is running and the images are present (they are pulled on first use by digest, or pre-pull):

```bash
docker pull node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5
docker pull rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab
```

See `docker/README.md` and `ESCROWAI_VERIFICATION_REPORT.md` for the Soroban compilation toolchain/memory caveat (the default Rust 1.83 sandbox is incompatible with soroban-sdk 22.0.0's `edition2024` requirement; a pre-cached Rust 1.88 image is provided in `docker/rust-precache.Dockerfile`).

---

## 6. Connecting a real AI provider (OpenAI-compatible)

Set in `.env` (server-side only):

```env
AI_PROVIDER=openai_compatible
AI_MODEL=gpt-4o-mini
AI_PROVIDER_API_KEY=your_key_here
AI_REQUEST_TIMEOUT_MS=30000
AI_MAX_TOKENS=2048
# Optional: point at a self-hosted OpenAI-compatible endpoint
# AI_BASE_URL=https://your-host/v1
```

The provider implements the OpenAI chat/completions format with `response_format: json_object`, Bearer auth, an `AbortController` timeout, and Zod validation of the model output. Malformed or schema-invalid responses are rejected and never fabricate a specification or code. Integration tests use a controlled mock HTTP server (`tests/aiProvider.test.ts`).

Do not assume an OpenAI-compatible endpoint is free. API keys are read only by `apps/api` and are never exposed to `apps/web`, project records, or API responses.

Real-provider verification against a live paid API is **NOT VERIFIED** without a valid key. See `ESCROWAI_VERIFICATION_REPORT.md`.

---

## 7. Build, typecheck, and test

```bash
npm run build        # build all workspaces (packages + API + web)
npm run typecheck    # tsc --noEmit across all workspaces
npm test             # Vitest: unit, API, integration, repository, security/sandbox, web
```

Scripts are defined in the root `package.json` and delegated to workspaces. Node >= 18 is required; the test suite uses Vitest and Supertest.

Expected current results (see `ESCROWAI_VERIFICATION_REPORT.md` for the authoritative, dated counts):
- Unit/API/integration/repository/security/web tests: all passing (71 tests across 9 files as of this recovery).
- Type checking: 8/8 workspaces.
- Production build: 8/8 workspaces.

---

## 8. Project workflow (Idea → Export)

The supported pipeline:

`Idea → Clarification → Specification → Approval → Architecture → Code Generation → Verification → Export`

- **Contracts (Soroban/Rust):** patterns `escrow`, `basic_token`, `access_control`, `simple_payments`, `milestone_payments`.
- **Plugins (TypeScript):** patterns `wallet_integration`, `account_info`, `transaction_prep`, `transaction_history`, `payment_monitoring`, `horizon_api`, `soroban_rpc`.
- Verification runs in the hardened sandbox; results are shown honestly (pass/fail/warning/not_configured/not_executed) and are **not** a security audit.
- Export produces the generated files plus the specification, architecture, and verification report. Deployment is a separate manual human step; EscrowAI never holds keys or moves funds.

---

## 9. Troubleshooting

- **API won't start in production:** `NODE_ENV=production` requires `DATABASE_URL`. Set it or run in `development`.
- **`401` on all project endpoints:** missing/expired session cookie or CSRF token. Log in again and include the `escrowai_csrf` cookie + `X-CSRF-Token` header for state-changing requests.
- **`429` on login:** rate limit reached (default 5 attempts / 15 min window, 15 min block). Wait or adjust `LOGIN_RATE_LIMIT_*`.
- **Verification shows `not_configured` for TypeScript:** Docker daemon not running or the digest-pinned Node image unavailable. The sandbox fails closed (no host execution).
- **Verification shows `not_configured`/OOM for Soroban compilation:** the default Rust 1.83 sandbox lacks `edition2024` support for soroban-sdk 22.0.0 and/or offline crates, and 512m may be insufficient for `stellar-xdr`. Use the pre-cached Rust 1.88 image (`docker/rust-precache.Dockerfile`) and/or a larger memory limit — see `docker/README.md` and the verification report.
- **AI returns errors:** check `AI_PROVIDER`, `AI_MODEL`, and that `AI_PROVIDER_API_KEY` is set (server-side) for `openai_compatible`. The demo provider needs no key.
- **Port conflict:** identify the process before acting; do not kill unknown processes.

---

## 10. Security notes

- Generated code is untrusted until verified. The sandbox is hardened and fails closed; host execution of untrusted code is disabled.
- Provider keys are server-side only. `.env` is gitignored; `.env.example` holds placeholders only.
- No secrets are committed. See `docs/SECURITY.md` for the full model and limitations.
