# EscrowAI — Verification Report

**Date:** 2026-12-27  
**Scope:** Recovery, stabilization, and verification of the EscrowAI AI-powered Stellar developer platform after removing unrelated employer/freelancer funding code and restoring the original platform.

Classification legend: **VERIFIED** (actually tested, not just inspected) · **PARTIALLY VERIFIED** · **NOT VERIFIED** · **BLOCKED**

---

## 1. Summary of current state

| Area | Classification | Key evidence |
|------|---------------|-------------|
| Test suite | **VERIFIED** | 71/71 tests pass across 9 files (as of 2026-12-27) |
| TypeScript typecheck | **VERIFIED** | 8/8 workspaces pass `tsc --noEmit` |
| Production build | **VERIFIED** | 8/8 workspaces build |
| Demo AI provider | **VERIFIED** | Deterministic; used in e2e API tests |
| Real OpenAI-compatible provider | **VERIFIED** (mock HTTP) | 12 tests: formatting, auth, parsing, errors, timeout, malformed responses |
| PostgreSQL persistence | **VERIFIED** | `escrowai` DB provisioned, migrations 001–003, CRUD + restart-survival tests pass |
| Git repository | **VERIFIED** | Repo initialized, initial commit, clean tree, no secrets |
| Contract generation (Soroban) | **VERIFIED** | 5 patterns generate correct Rust; full pipeline e2e passes |
| Plugin generation (TypeScript) | **VERIFIED** | 7 patterns; real `tsc` + `vitest` in sandbox pass |
| Verification sandbox (hardening) | **VERIFIED** | Fail-closed, path blocking, static security, digest pinning, timeout |
| Soroban compilation inside sandbox | **BLOCKED (environment)** | Default Rust 1.83 image incompatible with soroban-sdk 22.0.0 (`edition2024`); no offline cache; 512m OOM on `stellar-xdr`. Pre-cache Docker 1.88 image provided. |
| Real paid AI provider (live API) | **NOT VERIFIED** | No API key; only mock-HTTP integration verified |
| Production mode (`NODE_ENV=production` + DB) | **PARTIALLY VERIFIED** | Code path enforced (requires DATABASE_URL); not run against production deployment |

---

## 2. Test results (current, dated)

Run: `npm test` (Vitest). Environment: local dev container, Node 22, PostgreSQL `escrowai` present, Docker available (with floating-tag images + digest-pinned images pulled).

```
Test Files  9 passed (9)
     Tests  71 passed (71)
```

Per-file:
- `tests/api.test.ts` — 22 (API auth, ownership, CSRF, rate limiting, e2e plugin pipeline)
- `tests/core-and-generators.test.ts` — 5 (core packages, generators, plugin real tsc+vitest verification)
- `tests/postgresPersistence.test.ts` — 2 (PostgreSQL CRUD + restart-survival, JSONB round-trips)
- `tests/projectRepository.test.ts` — 7 (in-memory repository ownership)
- `tests/security-and-sandbox.test.ts` — 5 (sandbox security, fail-closed, timeout, cache-miss classification)
- `tests/low-findings.test.ts` — 14 (digest pinning, generators, migration 003, Postgres CRUD)
- `tests/aiProvider.test.ts` — 12 (OpenAI-compatible provider vs mock HTTP server)
- `tests/contractPipeline.test.ts` — 2 (full contract pipeline, honest verification reporting)
- `tests/web.test.tsx` — 2 (frontend pages)

Mocked vs real:
- AI: all API/core tests use `MockDemoProvider` (mocked). `tests/aiProvider.test.ts` uses a controlled mock HTTP server (not a real paid provider).
- Verification: plugin real `tsc`+`vitest` run inside Docker (real toolchain, mock-free). Soroban compile not executed in default sandbox (see §4).
- Persistence: in-memory tests mocked; PostgreSQL tests real against `escrowai`.

---

## 3. What is verified (actually tested)

### 3.1 Project integrity & toolchain
- `npm test`: 71/71 pass. `npm run typecheck`: 8/8. `npm run build`: 8/8.

### 3.2 AI provider abstraction (`packages/ai-engine`)
- `MockDemoProvider` implements all workflows with Zod validation; deterministic; independent.
- `OpenAICompatibleProvider` verified via `tests/aiProvider.test.ts` against a controlled Node HTTP server:
  - baseUrl + `/chat/completions`, Bearer auth, `model`, `max_tokens`, `response_format: json_object`, system/user messages.
  - Structured JSON parsing; tolerance for surrounding whitespace/newlines.
  - Errors: non-OK HTTP (401), empty content, malformed JSON, Zod schema failure — all throw; no fabricated spec/code.
  - Timeout via `AbortController`.
  - Missing API key throws; `createAIEngine` falls back to demo without a key and selects the real provider with a key.
- **Real live-provider call: NOT VERIFIED** (no API key; no assumption that a compatible endpoint is free).

### 3.3 Git recovery
- Repo initialized; initial commit created; working tree clean; `.env`, `node_modules/`, `dist/`, `build/`, `.escrow-ai/` ignored; `.env.example` preserved; no secrets committed. No remote push (not authorized).

### 3.4 PostgreSQL persistence
- `escrowai` database created; migrations 001/002/003 applied (8 tables; `owner_id` canonical; JSONB columns present).
- `PostgresProjectRepository` CRUD with ownership enforcement verified (`tests/low-findings.test.ts` LOW-3, `tests/postgresPersistence.test.ts`).
- Records persist across repository "restarts" (new instances/connections), including specification, activities, conversations JSONB round-trips.
- API switches to PostgreSQL mode when `DATABASE_URL` set (health `databaseConfigured: true`, create 201, list shows record).
- Demo/in-memory mode works independently when `DATABASE_URL` unset (all API tests pass without it).

### 3.5 Core product workflow
- Plugin e2e (api.test.ts): idea → clarify → spec → approve → architecture → generate → verify (`passed`) with real sandbox tsc+vitest.
- Contract pipeline (contractPipeline.test.ts): full pipeline completes; generated Soroban Rust verified correct (`require_auth`, `DataKey`, `#[contract]`, `Env::default` tests); complete project record/ export persisted; verification report honest.
- Pipeline boundaries enforced (400/403 for wrong pipeline, unapproved spec, cross-owner access, seeded read-only).

### 3.6 Generators
- Soroban: 5 patterns (escrow, basic_token, access_control, simple_payments, milestone_payments) produce Cargo.toml + src/lib.rs + src/test.rs + README.md.
- Plugins: 7 patterns produce package.json + tsconfig.json + src/index.ts + src/index.test.ts + README.md; architecture/spec consistency enforced (conflict throws).
- Deterministic output; spec/architecture fields flow into README.

### 3.7 Verification sandbox & security
- Fail-closed when no Docker/runtime (no host fallback).
- Path traversal/absolute/null/shell-metachar blocking; symlink escape blocking.
- Static security: secret patterns (S… seed, sk-…, PEM), `build.rs` blocked, `require_auth`/unsafe/`.unwrap` warnings, plugin lifecycle scripts/eval/new Function/child_process blocked.
- Digest-pinned image enforcement; floating tags rejected; non-pinned configured → not_configured.
- Sandbox timeout + workspace cleanup verified.
- Offline Cargo cache-miss classified distinctly from real compile errors.

---

## 4. BLOCKED / not verified — honest limitations

### 4.1 Soroban compilation inside the default verification sandbox — BLOCKED (environment)
Observed via `tests/contractPipeline.test.ts` and direct sandbox runs:
- Default Rust image `rust@sha256:540c902e...` is **1.83.0**, which cannot compile soroban-sdk 22.0.0's dependency tree (`edition2024` requires Cargo ≥ 1.85). → `cargo check --offline` fails at resolution.
- The default image has **no offline cargo cache** and the sandbox runs `--network=none`, so dependencies cannot be fetched.
- Even with a pre-cached **Rust 1.88** image (provided in `docker/rust-precache.Dockerfile`) that fixes toolchain + cache, compiling `stellar-xdr` (part of soroban-sdk 22.1.0) is **OOM-killed (SIGKILL)** under the verification's hardcoded `--memory=512m` from a fresh workspace.

Result: in the default hardened configuration, the Rust compile/test checks report `not_configured`/`warning` (honestly), not `passed`. The TypeScript plugin verification genuinely passes `passed` (real `tsc`+`vitest` in Docker).

Mitigations provided (not silently changed):
- `docker/rust-precache.Dockerfile` builds a digest-pinned Rust 1.88 pre-cached image (fixes toolchain + offline cache; registry permissions widened for the non-root sandbox user).
- To fully enable offline Rust compilation, the sandbox memory limit for contract compilation must be increased above 512m (a documented hardening tradeoff) or a pre-populated target directory must be used. This is intentionally not changed without explicit approval because it alters the documented security posture (`--memory=512m`).

### 4.2 Real paid AI provider (live API) — NOT VERIFIED
No valid `AI_PROVIDER_API_KEY` is available. The provider is verified against a mock HTTP server (formatting/parsing/errors/timeout/malformed handling), but no live paid-provider call was made. Do not assume an OpenAI-compatible endpoint is free.

### 4.3 Production deployment mode — PARTIALLY VERIFIED
The code enforces that `NODE_ENV=production` requires `DATABASE_URL` (refuses in-memory fallback). Not run against a real production deployment/infrastructure.

---

## 5. Security notes

- Verification sandbox: hardened Docker (`--network=none`, `--read-only`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, non-root, no-new-privileges), digest-pinned images, fail-closed, host execution disabled.
- Path traversal, symlink escape, secret exposure, dynamic code execution, lifecycle scripts, `child_process`, `build.rs` all blocked.
- Auth: HttpOnly/SameSite=Strict cookies, CSRF double-submit, login rate limiting, demo isolation, IDOR prevention, seeded read-only.
- Database: parameterized SQL, ownership-aware queries, `owner_id` canonical (migration 003).
- Provider keys server-side only; `.env` gitignored; `.env.example` placeholders only.

---

## 6. Remaining blockers / follow-ups (not silently papered over)

1. Rust compilation verification in the default hardened sandbox (toolchain 1.83 + no cache + 512m OOM). Enable via the pre-cached Rust 1.88 image and a documented memory increase, or accept `not_configured` honestly.
2. Real live-AI-provider verification (needs a valid API key and explicit authorization to use a paid endpoint).
3. Production-mode runtime validation against a real deployment.

---

## 7. Exact commands to start

Demo mode (no PostgreSQL, no paid AI):
```bash
npm install
npm run dev:api   # :4000
npm run dev:web   # :5173 (proxies /api -> :4000)
```

With PostgreSQL (set `DATABASE_URL` in `.env`, e.g. `postgresql://user@/escrowai?host=/var/run/postgresql`):
```bash
npm run dev:api
npm run dev:web
```

Full checks:
```bash
npm run typecheck && npm run build && npm test
```

See `ESCROWAI_SETUP_GUIDE.md` for prerequisites, configuration, troubleshooting, and the full env reference.
