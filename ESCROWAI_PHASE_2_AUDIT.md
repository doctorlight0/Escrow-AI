# EscrowAI — Phase 2 Engineering Audit

**Date:** 2026-12-26  
**Scope:** Full-stack, security, Soroban/Rust, Stellar TypeScript, AI engine, and UI/UX engineering audit of the EscrowAI MVP prior to Phase 3 implementation.

---

## 1. Executive Summary

The EscrowAI MVP establishes a clean, well-structured monorepo (`apps/web`, `apps/api`, and 6 internal packages) that builds, typechecks, and passes its 9 baseline Vitest/Supertest/RTL tests without requiring a paid AI API or PostgreSQL instance.

However, the audit identified several **critical and high-severity gaps** that must be addressed before production readiness:
1. **Unauthenticated API routes & missing project ownership**: `apps/api/src/routes/apiRoutes.ts` has no authentication middleware protecting project CRUD, generation, or verification endpoints, and `ProjectRecord` has no `ownerId` check.
2. **Verification workspace is not an OS/network sandbox**: `packages/verification` executes `cargo` and `vitest` directly on the host OS via `execFile` in a temporary directory without container/namespace isolation, memory limits, or network blocking.
3. **Offline Cargo cache misreporting**: `cargo check --offline` fails with `attempting to make an HTTP request, but --offline was specified` (missing `ctor v0.2.9` in local cache), which `packages/verification` currently misclassifies as a compilation failure instead of `not_configured`.
4. **Template-only generators**: Both `contract-generator` and `plugin-generator` ignore `spec.functionalRequirements`, `spec.permissions`, and `architecture`, and all 7 plugin patterns currently emit identical runtime methods (`getAccountSummary` and `getLatestLedger`).
5. **Vite dynamic import chunking bug**: `LandingPage.tsx` statically imports `StellarFallbackVisual` from `StellarNetwork3D.tsx`, preventing `three` from lazy-splitting into an async chunk.

---

## 2. Features Verified Working

- **Monorepo Build & Typecheck**: All 8 workspaces compile (`npm run build`) and pass `tsc --noEmit` (`npm run typecheck`).
- **Baseline Test Suite**: 3 test files, 9/9 tests pass (`npm test`).
- **Plugin Generation & Verification**: All 7 plugin patterns (`wallet_integration`, `account_info`, `transaction_prep`, `transaction_history`, `payment_monitoring`, `horizon_api`, `soroban_rpc`) generate valid TypeScript projects that pass `File & Project Structure Validation`, `Static Security Rule Checks`, `tsc --noEmit`, and `vitest run`.
- **Pipeline Separation**: `POST /api/projects/:projectId/generate/contract` rejects `stellar_plugin` projects with HTTP `400`, and `generate/plugin` rejects `soroban_contract` projects.
- **Specification Approval Gate**: Both generation endpoints reject unapproved specifications and unresolved required clarification questions with HTTP `400`.
- **Demo AI Engine**: `MockDemoProvider` deterministically executes `clarify`, `specification`, `architecture`, `explain_code`, `review_code`, and `security_analysis` with Zod schema validation and `isDemo: true` labeling.
- **Auth Endpoints**: `POST /api/auth/register` (using `scrypt` + random 16-byte salt + `timingSafeEqual`), `POST /api/auth/login`, `POST /api/auth/demo`, and `GET /api/auth/me` work as implemented.

---

## 3. Features Only Partially Implemented

- **Soroban Contract Verification**: `cargo fmt --check` executes and detects formatting diffs, but `cargo check --offline` and `cargo test --offline` cannot complete in this environment because transitive crates (e.g., `ctor v0.2.9`) are not cached offline.
- **Pattern Specialization**:
  - `contract-generator` differentiates the 5 contract patterns, but ignores user-edited `functionalRequirements`, `permissions`, `inputs`, `outputs`, and `architecture`.
  - `plugin-generator` generates the same `getAccountSummary` / `getLatestLedger` methods for all 7 patterns (`transaction_prep`, `transaction_history`, `payment_monitoring`, and `wallet_integration` lack pattern-specific implementations).
- **OpenAI-Compatible Live Provider**: `OpenAICompatibleProvider` is implemented with `AbortController` timeouts and Zod validation, but has no retry/backoff logic and is untested against a live API (no `.env` / `AI_PROVIDER_API_KEY` configured).
- **PostgreSQL Persistence**: `apps/api/src/db/001_initial.sql` defines the schema, but `apps/api` uses the in-memory `ProjectStore` only (no `pg` driver or repository layer wired yet).
- **Stellar Wallet Auth**: Explicitly documented as planned in `AuthPage.tsx`; not implemented.
- **3D Lazy Chunking**: `StellarNetwork3D` is wrapped in `React.lazy`, but `StellarFallbackVisual` is statically imported from the same file, defeating bundle splitting.

---

## 4. Failed Tests and Reasons

- **Vitest Baseline (`npm test`)**: 0 failures (9/9 passed).
- **Contract Audit Execution (5 patterns)**:
  - `cargo fmt --check`: **Failed** on all 5 patterns (`escrow`, `basic_token`, `access_control`, `simple_payments`, `milestone_payments`) because generated `use soroban_sdk::{...}` lines exceed `rustfmt` default line width.
  - `cargo check --offline`: **Blocked by offline Cargo cache** on all 5 patterns (`Locking 202 packages... Adding soroban-sdk v22.0.11... error: failed to download ctor v0.2.9 — Caused by: attempting to make an HTTP request, but --offline was specified`). This is an **offline dependency cache gap**, not a Rust syntax or Soroban SDK compilation failure.
  - `cargo test --offline`: **Not executed** because `cargo check --offline` could not resolve uncached crates.

---

## 5. Contract Generator Findings (`packages/contract-generator`)

| Pattern | Cargo.toml | `soroban-sdk` | `cargo fmt --check` | `cargo check --offline` | Security / Logic Findings |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `escrow` | Valid (`cdylib`, `overflow-checks = true`) | `22.0.0` (resolves `22.0.11`) | Failed (line wrap) | Offline cache miss (`ctor v0.2.9`) | Tracks `amount: i128` in state only; does not transfer real tokens via `token::Client`. No deadline/timeout refund path. |
| `basic_token` | Valid | `22.0.0` | Failed (line wrap) | Offline cache miss | Missing `total_supply`, `burn`, `decimals`, `symbol`, and SEP-41 `allowance`/`transfer_from`. |
| `access_control` | Valid | `22.0.0` | Failed (line wrap) | Offline cache miss | Single `Admin` only; no `transfer_admin` or `renounce_role`. |
| `simple_payments` | Valid | `22.0.0` | Failed (line wrap) | Offline cache miss | `record_payment` increments a counter and emits an event; does not invoke `token::Client::transfer`. |
| `milestone_payments` | Valid | `22.0.0` | Failed (line wrap) | Offline cache miss | `add_milestone` overwrites `DataKey::Milestone(id)` without checking if `id` already exists (risk of overwriting an approved milestone). `approve_milestone` does not transfer funds. |

**Cross-cutting finding**: `generateSorobanContract(spec, architecture)` accepts `architecture` (`_architecture`) but ignores it, as well as `spec.functionalRequirements` and `spec.permissions`.

---

## 6. Plugin Generator Findings (`packages/plugin-generator`)

All 7 patterns (`wallet_integration`, `account_info`, `transaction_prep`, `transaction_history`, `payment_monitoring`, `horizon_api`, `soroban_rpc`) were generated and verified:
- **TypeScript (`tsc --noEmit`)**: 7/7 passed.
- **Unit Tests (`vitest run`)**: 7/7 passed (3 tests each: key validation, network config, invalid key rejection).
- **Network Config**: Correctly configures `testnet`, `futurenet` (`Networks.FUTURENET`), and `local` endpoints without touching private keys or signing transactions.
- **Gaps Found**:
  1. **Uniform code output**: All 7 patterns emit identical `getAccountSummary` and `getLatestLedger` methods. `transaction_prep` does not build unsigned XDR transactions (`TransactionBuilder`), `transaction_history` does not query `horizon.transactions()`, `payment_monitoring` does not stream/poll `horizon.payments()`, and `wallet_integration` does not define a signer adapter interface.
  2. **Unused `timeoutMs` config**: `StellarPluginConfig.timeoutMs` is declared in the interface but never applied to `Horizon.Server` or `rpc.Server` requests.

---

## 7. Sandbox Security Findings (`packages/verification`)

**Important**: `packages/verification` uses a **temporary directory** (`.escrow-ai/verify-<projectId>-<timestamp>`) and Node `execFile`, **not** an OS-level security sandbox.

| Security Control | Status | Finding |
| :--- | :--- | :--- |
| **Isolated Process** | Partial | Runs `cargo`, `tsc`, and `vitest` in child processes via `execFile` (`shell: false`), sharing the host user's UID/GID and kernel. |
| **Timeouts** | Implemented | Enforces `timeoutMs` (default `45_000` ms) and `maxBuffer: 1MB`. |
| **Memory / CPU / PID Limits** | **Missing** | No `rlimit`, cgroup, or Docker/container resource caps. Generated test code could exhaust host RAM or spawn subprocesses. |
| **Network Isolation** | **Missing** | `tsc` and `vitest` run with full host network access (`cargo` uses `--offline`, but generated JS/TS tests are not network-isolated). |
| **Filesystem Isolation** | **Weak** | Path traversal is blocked when writing files (`..` / absolute paths rejected), and `env` is filtered, **but** generated `vitest` tests or `build.rs` scripts execute as the host user and can read any file readable by the host user. Symlinks to `node_modules` are created in the workspace. |
| **Command Allowlist** | Implemented | Hardcoded to `cargo` (`fmt`, `check`, `test`) and `process.execPath` (`tsc`, `vitest`). |
| **Env / Secret Protection** | Implemented | `runCmd` passes only `PATH`, `HOME`, `CARGO_HOME`, `RUSTUP_HOME` — `AI_PROVIDER_API_KEY` and `DATABASE_URL` are not passed to child processes. |
| **Cleanup** | Implemented | `finally` block runs `fs.rm(workspaceDir, { recursive: true, force: true })`. |
| **Offline Detection Bug** | **Bug** | `packages/verification` checks `stderr.includes('no matching package named')` for offline Cargo cache misses, missing `attempting to make an HTTP request, but --offline was specified`, causing false `failed` status instead of `not_configured`. |

---

## 8. AI Provider Findings (`packages/ai-engine`)

- **`MockDemoProvider`**: Works reliably for all 6 implemented workflows (`clarify`, `specification`, `architecture`, `explain_code`, `review_code`, `security_analysis`), validates outputs with Zod, and marks `isDemo: true`. Note: `generate_contract` and `generate_plugin` are listed in `AIWorkflowType` but throw `Unsupported workflow in Demo Provider` if called directly on `MockDemoProvider` (generators are invoked separately instead).
- **`OpenAICompatibleProvider`**:
  - Enforces timeout via `AbortController` + `clearTimeout` in `finally`.
  - Reads `AI_PROVIDER_API_KEY` from server config only; never logs or returns it.
  - Parses JSON and validates via `request.schema.parse(json)`.
  - **Missing**: No retry/exponential backoff on transient `429`/`5xx` errors; assumes `response_format: { type: 'json_object' }` is supported by all OpenAI-compatible endpoints; does not strip markdown code fences if a model wraps JSON in ```` ```json ````; **not tested against a live provider** (no key configured).

---

## 9. Authentication and Persistence Findings (`apps/api`)

- **Password Hashing**: Uses `node:crypto` `scryptSync` with a 16-byte random salt and `timingSafeEqual` — cryptographically sound.
- **Sessions**: In-memory `Map<string, SessionUser>` with UUID tokens. Tokens are lost on API restart, have no expiration/TTL, and no rate limiting on `/api/auth/login`.
- **Authorization & Ownership (CRITICAL)**:
  - **Zero auth middleware on project/AI routes**: All `/api/projects*` and `/api/ai/*` routes in `apps/api/src/routes/apiRoutes.ts` are publicly accessible without checking `Authorization: Bearer <token>`.
  - **No project ownership**: `ProjectRecord` has no `userId` field; any caller can read, modify, or delete any project (including seeded demo projects).
- **Request Validation & Error Handling**: Uses Zod schemas and centralized `errorHandler` cleanly. `updateProject` and `clarifyProject` validate payloads.
- **Persistence**: Uses in-memory `Map` (`ProjectStore`). PostgreSQL DDL exists (`apps/api/src/db/001_initial.sql`), but no `pg` pool, migration runner, or repository abstraction is wired.

**Safe PostgreSQL Migration Plan (Do Not Implement Yet)**:
1. Introduce a `ProjectRepository` and `AuthRepository` interface in `apps/api/src/repositories/`.
2. Keep `InMemoryProjectRepository` as the fallback when `DATABASE_URL` is unset (preserving zero-config demo mode).
3. Add `pg` + a lightweight SQL migration runner executing `001_initial.sql` on startup when `DATABASE_URL` is configured.
4. Add `user_id` ownership checks in `authMiddleware` before exposing PostgreSQL-backed projects.

---

## 10. Frontend Findings (`apps/web`)

- **Working Workflows**: Project creation (3-step wizard), clarification Q&A, spec generation & approval, architecture generation, contract/plugin generation, verification execution, code inspection, AI explain/review, and JSON bundle export all connect to real `apps/api` endpoints.
- **Gaps & UX Issues Found**:
  1. **3D Bundle Splitting Warning**: `LandingPage.tsx` statically imports `StellarFallbackVisual` from `StellarNetwork3D.tsx`, which forces `three` (`836.36 kB` minified / `223.98 kB` gzipped) into the landing chunk instead of lazy-loading it.
  2. **Auth State Not Enforced on Routes**: `/dashboard`, `/projects/new`, and `/projects/:projectId*` render even when `user` is `null` (because `AuthContext` does not redirect or auto-initialize a demo session).
  3. **No Confirmation Dialog on Delete**: `DashboardPage.tsx` deletes a project immediately on clicking the trash icon without a confirmation dialog.
  4. **Workspace `Request Changes` Loop**: `WorkspacePage.tsx` allows sending chat messages to `/clarify`, but does not regenerate/patch code files from follow-up change requests after generation.
  5. **Export Format**: Export downloads a single `.json` bundle rather than a `.zip` archive of the generated Cargo/npm project.
  6. **Accessibility**: Form inputs in `SpecificationPage.tsx` and `CreateProjectPage.tsx` lack `htmlFor`/`id` label associations on several fields.

---

## 11. Severity-Ranked Issues

### Critical
1. **Unauthenticated Project & AI Endpoints (`apps/api`)**: `/api/projects*` and `/api/ai/*` have no auth middleware or `userId` ownership enforcement.
2. **Host-Level Execution in Verification (`packages/verification`)**: Generated code (`vitest` tests, Rust `build.rs` if added) runs on the host OS without container/cgroup/network isolation.

### High
3. **Offline Cargo Cache Misclassification (`packages/verification`)**: Reports `attempting to make an HTTP request, but --offline was specified` as a `failed` compilation instead of `not_configured`.
4. **Uniform Plugin Templates (`packages/plugin-generator`)**: All 7 plugin patterns emit identical runtime methods, and `timeoutMs` is unused.
5. **In-Memory Only Persistence & Non-Expiring Sessions (`apps/api`)**: Sessions and projects reset on server restart; no login rate limiting.

### Medium
6. **Generated Rust Code Fails `cargo fmt --check` (`packages/contract-generator`)**: Long `use soroban_sdk::{...}` imports fail `rustfmt` check on all 5 patterns.
7. **Contract Logic Gaps (`packages/contract-generator`)**: `escrow` and `simple_payments` do not invoke `soroban_sdk::token::Client`; `milestone_payments::add_milestone` can overwrite existing milestones.
8. **3D Chunk Not Lazy-Split (`apps/web`)**: Static import of `StellarFallbackVisual` from `StellarNetwork3D.tsx` pulls `three` into the main bundle.
9. **OpenAI Provider Resilience (`packages/ai-engine`)**: No retry/backoff or markdown-fence stripping for live LLM responses.

### Low
10. **Missing Delete Confirmation & Label `htmlFor` (`apps/web`)**: Immediate delete on click; minor accessibility label associations.
11. **JSON-Only Export (`apps/web`)**: Exports `.json` bundle instead of runnable `.zip` project archive.

---

## 12. Recommended Implementation Order (Phase 3)

1. **Fix Verification Offline Detection & Rust Formatting** (`packages/verification`, `packages/contract-generator`) — quick, high-impact accuracy fix.
2. **Add API Auth Middleware, Session TTL, & Project Ownership** (`apps/api`) — close critical security gap before adding DB persistence.
3. **Separate `StellarFallbackVisual` for True 3D Lazy Loading + Add Delete Confirmation & `htmlFor` Labels** (`apps/web`).
4. **Specialize All 7 Plugin Templates + Wire `timeoutMs` & Contract `token::Client` / Milestone Guard** (`packages/plugin-generator`, `packages/contract-generator`).
5. **Harden `OpenAICompatibleProvider`** (retries, fence stripping) and **Containerize/Sandbox Verification** (`docker run --network=none --memory=512m` when Docker is available).
6. **Wire PostgreSQL Repository** (`apps/api/src/db/001_initial.sql`).

---

## 13. Exact Commands Used and Results

| Command | Result | Notes |
| :--- | :--- | :--- |
| `npm run build` | **Exit 0** | 8/8 workspaces built (`vite build` produced `dist/assets/three-D1hIV1cf.js` 836.36 kB with static-import chunk warning). |
| `npm run typecheck` | **Exit 0** | 8/8 workspaces passed `tsc --noEmit`. |
| `npm test` | **Exit 0** | 3 test files passed, **9/9 tests passed** (`core-and-generators.test.ts` 4/4, `api.test.ts` 3/3, `web.test.tsx` 2/2). |
| Contract 5-pattern audit script (`cargo fmt --check`, `cargo check --offline`) | **Exit 0** (script) | `fmt`: 5/5 failed (line wrap); `check --offline`: 5/5 blocked by uncached `ctor v0.2.9` (`attempting to make an HTTP request, but --offline was specified`). |
| Plugin 7-pattern audit script (`runVerification`) | **Exit 0** | 7/7 patterns returned `overallStatus: "passed"` across File, Security, `tsc --noEmit`, and `vitest run`. |
| `test -f .env` | **Exit 0** | `.env not present (demo defaults active)`. |
