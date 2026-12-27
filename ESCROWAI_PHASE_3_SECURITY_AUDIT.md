# EscrowAI — Phase 3 Independent Security & Integration Audit

**Date:** 2026-12-27  
**Scope:** Independent verification of the Phase 3 implementation in the EscrowAI monorepo (`/home/acknowlege/Desktop/escrow-ai`).  
**Method:** Source-code inspection, live test execution, Docker sandbox execution, PostgreSQL integration testing, and production-bundle inspection.  
**Constraint honored:** No application source code was modified. No tests were removed or weakened. No secrets exposed. No commits/pushes/deploys.

---

## Verdict Key

- **PASS** — Independently verified against source code and/or live execution.
- **PARTIAL** — Implemented but incompletely verified, or implemented with a notable caveat.
- **FAIL** — Missing or demonstrably incorrect.
- **BLOCKED** — Cannot be tested because infrastructure/credentials are unavailable.

---

## 1. Executive Summary

The Phase 3 implementation is substantially complete and the core security controls are genuinely present in the source code. Build (8/8), typecheck (8/8), and the test suite (28/28 across 5 files) all pass. The API enforces authentication and project ownership on every protected route; the verification engine executes untrusted generated code inside a hardened Docker container and fails closed when Docker is unavailable; the PostgreSQL repository layer is implemented and enforces ownership at the query level; plugin patterns are genuinely distinct; and the frontend bundles Three.js in a separate lazy-loaded async chunk.

However, the implementation is **not production-ready as-is**. Several genuine weaknesses were identified, the most significant being:

1. **Demo-mode ownerId sharing** — all demo sessions share a single `ownerId` (`demo-developer`), so any demo user can access any demo-created project. Since demo mode is the default (no API key required), this is a cross-user access path affecting the default experience.
2. **Bearer tokens stored in `localStorage`** with no `HttpOnly` cookie fallback — vulnerable to XSS token theft.
3. **No rate limiting on `/auth/login`** — vulnerable to brute-force password guessing.
4. **PostgreSQL report inaccuracy** — the Phase 3 report claims no PostgreSQL instance is available, but a local PostgreSQL is accepting connections; the integration works and was verified live. The only gap is that `DATABASE_URL` is unset in the environment.

These do not invalidate the implemented controls, but they must be remediated before production deployment.

---

## 2. Repository State

- **Working tree:** Untracked (no `.git` directory; `git status` → "not a git repository").
- **Files added during Phase 3 continuation:** `tests/projectRepository.test.ts` (new); `tests/api.test.ts` extended (4 new regression tests); `ESCROWAI_PHASE_3_REPORT.md` (new).
- **No application source files were modified** during the continuation; all Phase 3 source changes predate this audit and were verified as-is.
- **Environment:** Docker daemon running (Server 27.1.1), images `node:20-bookworm` and `rust:1.83-slim` present locally; `cargo`/`rustc` 1.99.1 available; Node v22.24.0; PostgreSQL accepting connections on `/var/run/postgresql` (user `acknowlege` can connect via peer auth).
- **Configuration:** No `.env` present; `DATABASE_URL` unset; `AI_PROVIDER_API_KEY` unset → demo/in-memory defaults active.

### Baseline verification (executed, not assumed)

| Check | Result |
|-------|--------|
| `npm run build` | PASS — 8/8 workspaces built |
| `npm run typecheck` | PASS — 8/8 workspaces |
| `npm test` | PASS — 28/28 tests across 5 files |
| `cargo fmt --check` (5 contract patterns) | PASS — all 5 rustfmt-clean |
| PostgreSQL integration (live DB) | PASS — create/read/update/delete + ownership enforced |

---

## 3. API Authentication & Authorization Findings

### Routes inspected (`apps/api/src/routes/apiRoutes.ts`)

| Route | Method | Protected? | Notes |
|-------|--------|------------|-------|
| `/health` | GET | No | Public health check (appropriate) |
| `/auth/register` | POST | No | Public registration (appropriate) |
| `/auth/login` | POST | No | Public login (appropriate) |
| `/auth/demo` | POST | No | Public demo login (appropriate) |
| `/auth/logout` | POST | Yes (`requireAuth`) | Line 36 |
| `/auth/me` | GET | Yes (`requireAuth`) | Line 37 |
| `/projects` | GET/POST | Yes | Lines 41-44 |
| `/projects/:projectId` | GET/PATCH/DELETE | Yes | Lines 42-44 |
| `/projects/:projectId/clarify` | POST | Yes | Line 47 |
| `/projects/:projectId/specification` | POST/PATCH | Yes | Lines 48-49 |
| `/projects/:projectId/architecture` | POST | Yes | Line 50 |
| `/projects/:projectId/generate/contract` | POST | Yes | Line 51 |
| `/projects/:projectId/generate/plugin` | POST | Yes | Line 52 |
| `/projects/:projectId/files` | GET | Yes | Line 55 |
| `/projects/:projectId/verification` | GET | Yes | Line 56 |
| `/projects/:projectId/verification/run` | POST | Yes | Line 57 |
| `/ai/explain`, `/ai/review` | POST | Yes | Lines 60-61 |

**No route bypasses authentication.** Every route that touches project data or AI code inspection is guarded by `requireAuth` (line 18-30 of `authMiddleware.ts`), which resolves the Bearer token through `authService.getSession(token)` and returns HTTP 401 for missing/invalid/expired tokens.

### Ownership enforcement (`apps/api/src/controllers/projectController.ts`)

`requireProject(projectId, ownerId)` (lines 37-47):
1. Fetches the project by ID via `projectRepo.getById(id)`.
2. Returns HTTP 404 if not found (no data leakage, no 500).
3. Returns HTTP 403 if `project.ownerId !== ownerId`.
4. `ownerId` is derived **solely** from the session token (`req.user.id`), never from client-supplied input.

`requireProject` is invoked on all 13 project-data routes (get/update/delete/clarify/specification/update-spec/architecture/generate-contract/generate-plugin/files/verification/run-verification). Verified by grep: 13 call sites, one per route.

### Session handling (`apps/api/src/services/authService.ts`)

- Passwords: `scryptSync` with 16-byte random salt, compared with `timingSafeEqual` (lines 26-38) — cryptographically sound.
- Sessions: in-memory `Map` with UUID tokens, configurable TTL (default 24h, line 24).
- Expiry: `getSession` evicts expired entries (lines 97-106) — fail-closed on expiry.
- Destruction: `invalidateSession` deletes the entry (lines 108-111).
- Demo mode: `createDemoSession` (lines 77-88) issues a real session with fixed `id: 'demo-developer'`; gated by `DEMO_MODE !== 'false'`.

### Cookie / CSRF

- Authentication uses **Bearer tokens** (Authorization header), not cookies. `cors` is configured with `credentials: true` and a specific `webOrigin`.
- Because tokens are Bearer (explicitly set by JS via `apps/web/src/services/api.ts`), cookie-based CSRF is not applicable. There is no separate CSRF token, which is acceptable for Bearer-token APIs but means the token must be handled carefully on the client (see finding MED-2).

### Test results (live)

- `tests/api.test.ts`: 9/9 passed, including unauthenticated access (15 routes → 401), nonexistent project ID → 404, tampered token → 401, cross-user access → 403, demo-session isolation from user projects → 403, full authenticated plugin pipeline, session logout/invalidation.

---

## 4. Docker Verification Sandbox Security Findings (HIGHEST PRIORITY)

### Source inspected: `packages/verification/src/index.ts`

#### Container isolation — PASS

| Control | Implementation | Verdict |
|---------|---------------|---------|
| Genuine container execution | `DockerSandboxProvider.runInSandbox` spawns `docker run ...` (lines 79-175) | PASS |
| Host execution impossible when Docker unavailable | `FailClosedProvider.isAvailable()` always returns `false`; `runVerification` pushes `not_configured` checks with `toolAvailable: false` (lines 178-194, 359-369) | PASS |
| Fail-closed (no silent host fallback) | When provider unavailable, reports `not_configured`, never executes on host | PASS |
| Non-root user | `--user ${uid}:${gid}` when `process.getuid/getgid` available (line 112) | PARTIAL — falls back to root if uid/gid unavailable (non-Linux) |
| Privilege escalation disabled | `--security-opt=no-new-privileges` (line 107) | PASS |
| Linux capabilities dropped | `--cap-drop=ALL` (line 106) | PASS |
| Docker socket exposed | **Not mounted** — no `/var/run/docker.sock` volume | PASS |
| Image selection | `node:20-bookworm` / `rust:1.83-slim` via env or defaults (lines 342-343) | PARTIAL — tags, not immutable digests (see LOW-4) |

#### Filesystem — PASS

| Control | Implementation | Verdict |
|---------|---------------|---------|
| Host directory access | `--read-only` root filesystem (line 105); only workspace + `/tmp` tmpfs writable | PASS |
| Volume mounts restricted | Only `workspaceDir:/workspace:rw` and optional `node_modules:/workspace/node_modules:ro` (lines 116-121) | PASS |
| Symlink/path traversal escape | `writeWorkspaceSafely`: `isUnsafeFilePath` + `realpath` containment checks (lines 317-336) | PASS |
| Sensitive env exposed | Child env limited to `PATH`, `HOME`, `CARGO_HOME`, `RUSTUP_HOME`; `AI_PROVIDER_API_KEY`/`DATABASE_URL` filtered (line 128) | PASS |
| Workspace cleanup | `finally` block `fs.rm(workspaceDir, {recursive:true, force:true})` (line 580) | PASS |

#### Network — PASS

| Control | Implementation | Verdict |
|---------|---------------|---------|
| Networking disabled | `--network=none` (line 104) | PASS |
| External/internal host access | Container has no network interface beyond loopback | PASS |

#### Resource controls — PASS

| Control | Implementation | Verdict |
|---------|---------------|---------|
| Memory limit | `--memory=512m` (line 108) | PASS |
| CPU limit | `--cpus=1` (line 109) | PASS |
| Process limit | `--pids-limit=128` (line 110) | PASS |
| Execution timeout | `setTimeout` kills container on timeout; `docker rm -f` cleanup (lines 144-149) | PASS |
| Output exhaustion | stdout/stderr capped at 1MB each (lines 135-142) | PASS |

#### Command validation — PASS

| Control | Implementation | Verdict |
|---------|---------------|---------|
| Command allowlist | `ALLOWED_CONTAINER_COMMANDS = {node, cargo}` (line 17); rejects anything else | PASS |
| No shell execution | `execFile`/`spawn` with default `shell: false` | PASS |
| Argument injection | Args passed as array, not shell string | PASS |

#### Live execution verified

The test `tests/security-and-sandbox.test.ts` > "enforces sandbox timeout and cleans up temporary workspace" (24.6s) actually runs `runVerification` with the real `DockerSandboxProvider` against a hanging vitest test inside `node:20-bookworm`, confirming: container execution works, timeout is enforced, and the workspace is cleaned up (directory empty after run).

**Overall sandbox verdict: PASS.** This is a genuine, fail-closed OCI isolation implementation — not a temp-directory sandbox masquerading as secure.

---

## 5. PostgreSQL Integration Findings

### Source inspected
- `apps/api/src/repositories/projectRepository.ts` (`PostgresProjectRepository`, lines 91-334)
- `apps/api/src/db/001_initial.sql`, `002_project_jsonb.sql`
- `apps/api/src/config/env.ts` (`databaseUrl` from `DATABASE_URL`, line 21)

### Design

`createProjectRepository(databaseUrl)` returns `PostgresProjectRepository` when `DATABASE_URL` is set, else `InMemoryProjectRepository` (lines 336-341). Demo mode (in-memory) is preserved when no DB is configured.

### Verification performed (live PostgreSQL)

A local PostgreSQL instance IS accepting connections (contradicting the Phase 3 report's claim that none is available). I created an isolated test database `escrowai_audit_test` and ran the `PostgresProjectRepository` end-to-end via `npx tsx`. All checks passed:

| Check | Result |
|-------|--------|
| `init()` runs migrations `001_initial.sql` + `002_project_jsonb.sql` | PASS |
| Parameterized SQL (`$1`, `$2`, …) — no string concatenation | PASS |
| Create project with ownerId | PASS |
| getById returns correct project + owner | PASS |
| listByOwner filters by owner_id | PASS |
| Owner update succeeds | PASS |
| Cross-user update returns `undefined` (no-op) | PASS |
| Cross-user delete returns `false` (no-op) | PASS |
| Owner delete succeeds | PASS |
| `WHERE id = $1 AND owner_id = $2` on delete | PASS |

### Findings

- **SQL injection resistance:** PASS — all queries use parameterized `$n` placeholders; no dynamic SQL concatenation.
- **Ownership-aware queries:** PASS — `listByOwner` uses `WHERE p.owner_id = $1`; `update`/`delete` use `WHERE id = $1 AND owner_id = $2`; `getById` does not filter by owner in SQL but the controller checks ownership in `requireProject` (defense in depth).
- **Missing DB connection handling:** PASS — when `DATABASE_URL` unset, falls back to in-memory store; `/health` reports `databaseConfigured: false`.
- **Connection pool:** `Pool({connectionString, max: 10, connectionTimeoutMillis: 5000})` (line 97) — reasonable defaults.
- **Migration compatibility:** `CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS` — idempotent, safe to re-run.

### Schema inconsistency (LOW-5)

Migration `001_initial.sql` creates `projects.user_id` (UUID, FK to `users(id)`), while `002_project_jsonb.sql` adds `projects.owner_id` (TEXT, DEFAULT `'demo-developer'`, NOT a FK). The repository uses `owner_id` (TEXT) for all ownership logic and ignores `user_id`. Two parallel ownership columns are redundant and confusing; `owner_id` being TEXT rather than UUID weakens referential integrity.

---

## 6. Soroban Contract Generator Findings

### Source inspected: `packages/contract-generator/src/index.ts`

All five patterns (`escrow`, `basic_token`, `access_control`, `simple_payments`, `milestone_payments`) were generated and checked.

| Pattern | cargo fmt --check | Notes |
|---------|-------------------|-------|
| escrow | PASS | `require_auth()` on initialize/release/refund; `AlreadyInitialized` guard |
| basic_token | PASS | mint/transfer/balance; admin require_auth |
| access_control | PASS | grant/revoke/has_role; admin require_auth |
| simple_payments | PASS | record_payment/get_total_routed; payer require_auth |
| milestone_payments | PASS | add_milestone/approve_milestone/get_milestone; `AlreadyApproved` guard prevents double-approval |

- **Formatting:** PASS — all 5 patterns pass `cargo fmt --check` (verified by running `cargo fmt --check` on generated output; `cargo fmt` changes zero files).
- **Syntax/security:** `cargo fmt`-clean output; no `unsafe` blocks; `build.rs` blocked by static security checks; `require_auth()` present on state-changing entry points.
- **Real tokens:** Correctly does NOT transfer real tokens (bounded demo patterns) — not a vulnerability, by design.
- **Cargo check --offline:** blocked only by missing `ctor v0.2.9` crate in the local offline cache. Correctly classified as `not_configured` (not `failed`) by `isOfflineCargoCacheMiss` (`packages/verification/src/index.ts`, lines 54-61). Genuine compile errors (e.g. `error[E0425]`) are still reported as `failed`.

### Completeness gap (LOW-6)

`generateSorobanContract(spec, _architecture)` (line 706) accepts `architecture` but ignores it (underscore-prefixed). `spec.functionalRequirements`, `permissions`, `inputs`, `outputs` are accepted by the schema but not incorporated into the generated Rust code. The generator differentiates by `pattern` only. This is a known, documented limitation — user-edited spec details do not shape generated code. Not a security issue, but a correctness gap if users expect their requirements to be reflected.

---

## 7. Stellar Plugin Generator Findings

### Source inspected: `packages/plugin-generator/src/index.ts`

All seven patterns generate **genuinely distinct** runtime methods:

| Pattern | Distinct method(s) | SDK usage validated |
|---------|-------------------|---------------------|
| wallet_integration | `connectWallet(adapter)`, `getAccountBalanceSummary(publicKey)` | `StrKey.isValidEd25519PublicKey`, Horizon `loadAccount` |
| account_info | `getAccountSummary(accountId)` | Horizon `loadAccount` (sequence, balances) |
| transaction_prep | `preparePaymentTransaction(input)` | `TransactionBuilder`, `Operation.payment`, `Asset.native()`, `Memo.text`, unsigned XDR (no signing/broadcast) |
| transaction_history | `getTransactionHistory(accountId, opts)` | `horizon.transactions().forAccount().limit().cursor().order().call()` with pagination |
| payment_monitoring | `fetchRecentPayments(accountId, opts)` | `horizon.payments().forAccount().limit().cursor().call()` |
| horizon_api | `getFeeStats()`, `getAccountRaw(accountId)` | `horizon.feeStats()`, `horizon.loadAccount` |
| soroban_rpc | `getHealth()`, `getLatestLedger()` | `rpc.Server.getHealth()`, `getLatestLedger()` |

- **timeoutMs:** Enforced via `withTimeout(promise, timeoutMs, label)` on every Horizon/RPC/wallet call (`StellarPluginConfig.timeoutMs`, default 15000ms; line 523). PASS.
- **Input validation:** `validatePublicKey` via `StrKey.isValidEd25519PublicKey`; `validateContractId` via `StrKey.isValidContract`; amount regex validation in `transaction_prep`. PASS.
- **Error handling:** All methods return `PluginResult` with `ok: false` and `error` string on exceptions; network errors caught and wrapped. PASS.
- **No signing/secret exposure:** Generated plugins never handle private keys; `transaction_prep` produces unsigned XDR with `signingRequired: true` and never signs or broadcasts. PASS.
- **Tests:** `tests/core-and-generators.test.ts` asserts each pattern's distinct method name is present and that `withTimeout` is used. Real `tsc --noEmit` + `vitest run` verification passes inside the Docker sandbox (test "generates Stellar TypeScript plugin and passes real tsc + vitest verification", 14.4s).

### Completeness gap (LOW-6, shared with contract generator)

`generateStellarPlugin(spec, _architecture)` ignores `architecture` (line 579). User-edited `functionalRequirements`/`permissions` are not reflected in generated code. Documented limitation.

---

## 8. AI Provider Security Findings

### Source inspected: `packages/ai-engine/src/index.ts`

| Control | Implementation | Verdict |
|---------|---------------|---------|
| API keys server-side only | `AI_PROVIDER_API_KEY` read via `loadEnv()` server-side; never passed to browser or project records | PASS |
| Mock mode without credentials | `MockDemoProvider` is default; works with no API key; `isDemo: true` labeling | PASS |
| Secret leakage in errors | Provider errors not logged/returned; OpenAI key never logged | PASS |
| Output validated before use | Zod schema validation (`request.schema.parse(json)`) on provider responses | PASS |
| AI output cannot bypass auth | AI endpoints (`/ai/explain`, `/ai/review`) take only `filePath`/`content`/`projectType` — no owner or project ID from client; ownership from session | PASS |
| AI-generated code passes verification | Generated files always routed through `runVerification` (sandbox) before use | PASS |

- **OpenAICompatibleProvider:** Implemented with `AbortController` timeouts and Zod validation. No live key configured, so untested against a live API. Missing retry/backoff and markdown-fence stripping (documented). Not a security bypass — demo provider is the default and is fully functional without credentials.

**Overall AI provider verdict: PASS.** Credentials remain server-side; demo mode works key-free; AI output is validated and sandboxed.

---

## 9. Frontend Performance Findings

### Source inspected
- `apps/web/src/pages/LandingPage.tsx`
- `apps/web/src/components/StellarNetwork3D.tsx`
- `apps/web/src/components/StellarFallbackVisual.tsx`

| Requirement | Implementation | Verdict |
|-------------|---------------|---------|
| Fallback visual does not import Three.js | `StellarFallbackVisual.tsx` is a pure SVG component with no imports | PASS |
| 3D visualization lazy-loaded | `const StellarNetwork3D = lazy(() => import('../components/StellarNetwork3D'))` (line 22) | PASS |
| Suspense boundary with fallback | `<Suspense fallback={<StellarFallbackVisual />}> <StellarNetwork3D /> </Suspense>` (lines 113-115) | PASS |
| Three.js not in main bundle | Production build: `three-D1hIV1cf.js` = 836.36 kB (async chunk); landing chunk `index-OJtmGpXs.js` = 90.27 kB | PASS |
| Reduced-motion support | `StellarNetwork3D` checks `prefers-reduced-motion` and skips 3D; `App.tsx` sets `MotionConfig reducedMotion="user"` | PASS |
| Mobile behavior | 3D skipped on `window.innerWidth < 640`; fallback shown | PASS |
| WebGL fallback | `hasWebGLSupport()` check; falls back to `StellarFallbackVisual` | PASS |

**Overall frontend verdict: PASS.** Three.js is cleanly split into a lazy async chunk; the landing page loads without it.

---

## 10. Full Test Results

Executed `npm test` (vitest run):

| Test file | Tests | Result |
|-----------|-------|--------|
| `tests/core-and-generators.test.ts` | 5 | PASS |
| `tests/api.test.ts` | 9 | PASS |
| `tests/projectRepository.test.ts` | 7 | PASS |
| `tests/web.test.tsx` | 2 | PASS |
| `tests/security-and-sandbox.test.ts` | 5 | PASS |
| **Total** | **28** | **28 passed** |

Build: 8/8 workspaces. Typecheck: 8/8 workspaces.

All results are **actual executions**, not assumptions. No tests were skipped.

---

## 11. Severity-Ranked Findings

### CRITICAL — none
No critical vulnerabilities found. Authentication, ownership, and sandbox isolation are genuinely implemented.

### HIGH — none
No high-severity findings. All Phase 3 critical requirements (auth, ownership, fail-closed isolation) are met.

### MEDIUM

**MED-1 — Demo-mode ownerId sharing (cross-user access in default mode)**
- **Location:** `apps/api/src/services/authService.ts`, line 82 (`id: 'demo-developer'`).
- **Condition:** `createDemoSession()` always creates a user with fixed id `demo-developer`. Every demo session shares this `ownerId`.
- **Impact:** Any demo user can read/update/delete any demo-created project via `requireProject(projectId, 'demo-developer')`, because `project.ownerId === 'demo-developer'` for all demo projects. Since demo mode is the default (no API key), this is the default multi-user experience.
- **Reproduction:** Log in as demo user A, create project P; log in (separate session/browser) as demo user B; `GET /api/projects/:P` with B's token → 200 (should be 403).
- **Fix:** Assign each demo session a unique ownerId (e.g., `demo-${randomUUID()}`) and scope seeded demo projects to that owner, or explicitly document demo mode as single-user/shared.

**MED-2 — Bearer tokens in `localStorage` (XSS exposure)**
- **Location:** `apps/web/src/context/AuthContext.tsx` lines 33-34; `apps/web/src/services/api.ts` line 6.
- **Condition:** Token and user persisted to `localStorage` (`escrowai_token`, `escrowai_user`), accessible to any JavaScript on the origin. No `HttpOnly` cookie option (Bearer auth precludes cookies, but localStorage is still XSS-vulnerable).
- **Impact:** XSS compromise exfiltrates the session token and user data.
- **Fix:** Shorten TTL, consider in-memory-only storage with refresh-token rotation, or implement XSS mitigations (CSP). Acceptable trade-off for an MVP but should be documented.

**MED-3 — No rate limiting on `/auth/login`**
- **Location:** `apps/api/src/controllers/projectController.ts`, `login` function (lines 545-560).
- **Condition:** No rate limiting, account lockout, or CAPTCHA on login.
- **Impact:** Brute-force password guessing against registered accounts.
- **Fix:** Add rate limiting (e.g., express-rate-limit) on `/auth/login` and `/auth/register`.

### LOW

**LOW-1 — Frontend trusts localStorage session without server validation**
- **Location:** `apps/web/src/context/AuthContext.tsx`, lines 20-30 (`useEffect` reads `escrowai_user` from localStorage and sets user without calling `/auth/me`).
- **Condition:** On page load, frontend restores `user` from localStorage without validating the token against the server.
- **Impact:** Session desync — frontend may show a logged-in user whose server session has expired, until the first API call fails. No global 401 handler to clear stale state.
- **Fix:** Validate restored session with `/auth/me` on mount; add a response interceptor to clear state on 401.

**LOW-2 — Docker images pinned by tag, not digest**
- **Location:** `packages/verification/src/index.ts`, lines 342-343 (`node:20-bookworm`, `rust:1.83-slim` defaults).
- **Condition:** Image tags are mutable; the image content could change underneath without the digest changing.
- **Impact:** Supply-chain risk — a tagged image could be retagged with different contents.
- **Fix:** Pin to immutable digests (e.g., `node:20-bookworm@sha256:...`) or build from a trusted Dockerfile.

**LOW-3 — Redundant/confusing ownership columns in PostgreSQL schema**
- **Location:** `apps/api/src/db/001_initial.sql` (line 16: `user_id` UUID FK) and `002_project_jsonb.sql` (line 4: `owner_id` TEXT DEFAULT 'demo-developer').
- **Condition:** Two ownership columns (`user_id` and `owner_id`) with different types; `owner_id` is TEXT, not a FK, defaulting to `'demo-developer'`. Repository uses only `owner_id`.
- **Impact:** Schema confusion; `owner_id` lacks referential integrity; default value means pre-002 rows are all owned by `demo-developer` unless updated.
- **Fix:** Consolidate to a single ownership column (prefer UUID FK to `users`).

**LOW-4 — Generators ignore `architecture` and user-edited spec fields**
- **Location:** `packages/contract-generator/src/index.ts` (line 709 `_architecture`); `packages/plugin-generator/src/index.ts` (line 579 `_architecture`).
- **Condition:** `functionalRequirements`, `permissions`, `inputs`, `outputs`, `architecture` are accepted by the schema but not reflected in generated code.
- **Impact:** User-edited requirements do not shape generated code; patterns are differentiated by `pattern` only.
- **Fix:** Incorporate spec inputs/outputs/permissions into generated code where semantically valid; document the limitation.

---

## 12. Verified Protections vs. Unverified Claims

| Claim (from Phase 3 report) | Verification status | Evidence |
|----------------------------|---------------------|----------|
| `requireAuth` on all `/api/projects*`, `/api/ai/*` | PASS | Route table inspected; 15 routes tested → 401 |
| Project ownership (403 cross-user) | PASS | `requireProject` code + live tests (cross-user get/update/delete → 403/undefined/false) |
| Nonexistent project ID → 404 | PASS | Code (line 40-42) + live test |
| Tampered token → 401 | PASS | Live test |
| Session TTL fail-closed | PASS | `getSession` expiry eviction (authService.ts lines 101-104) + live test |
| Genuine Docker isolation | PASS | Live Docker execution in test (24.6s) + source flags |
| Fail-closed when Docker unavailable | PASS | `FailClosedProvider` + `not_configured` checks + live test |
| Network disabled (`--network=none`) | PASS | Source line 104 |
| CPU/memory/pid/fs limits | PASS | Source lines 108-112 |
| No host fallback / no shell execution | PASS | `shell: false` default; FailClosedProvider |
| Secrets filtered from child env | PASS | Source line 128 (only PATH/HOME/CARGO_HOME/RUSTUP_HOME) |
| Path traversal/symlink blocked | PASS | `writeWorkspaceSafely` realpath containment + live test |
| Offline Cargo classified `not_configured` | PASS | `isOfflineCargoCacheMiss` + live test |
| 7 distinct plugin patterns | PASS | Source + distinct-method test assertions |
| `timeoutMs` enforced | PASS | `withTimeout` on every network call + test |
| `cargo fmt --check` passes (5 patterns) | PASS | Live `cargo fmt --check` on generated output |
| PostgreSQL repo ownership enforced | PASS | Live DB integration test (cross-user update/delete blocked) |
| Three.js lazy-loaded, out of landing bundle | PASS | Production build output (836kB async chunk vs 90kB landing) |
| Fallback visual has no Three.js | PASS | Source inspection (zero imports) |
| Build 8/8, typecheck 8/8, tests 28/28 | PASS | Live execution |

### Claims that were INACCURATE in the Phase 3 report

- **"No PostgreSQL instance running (in-memory demo mode)"** — INACCURATE. A local PostgreSQL IS accepting connections on `/var/run/postgresql` (verified via `pg_isready` and `psql`). The repository integration was tested live and works. The only gap is that `DATABASE_URL` is unset in the environment, so the app defaults to in-memory mode. This is a **configuration gap, not an infrastructure absence.**

---

## 13. Recommended Remediation Steps

1. **Fix MED-1 (demo ownerId):** Give each demo session a unique `ownerId` so demo users cannot access each other's projects, or document demo mode as single-user/shared.
2. **Add MED-3:** Rate-limit `/auth/login` and `/auth/register`.
3. **Address MED-2 / LOW-1:** Validate restored frontend session against `/auth/me` on mount; add a 401 response interceptor to clear stale auth state; consider shorter session TTL.
4. **Address LOW-2:** Pin Docker images to immutable digests.
5. **Address LOW-3:** Consolidate `user_id`/`owner_id` to a single UUID FK ownership column.
6. **Address LOW-4:** Incorporate user-edited spec fields into generated code or document the limitation clearly.
7. **Configure `DATABASE_URL`** to exercise PostgreSQL persistence in staging/production; keep in-memory fallback for demo.
8. **Pre-cache Cargo crates** (e.g., `cargo fetch`) in the Rust verification image if offline `cargo check/test` is required.

---

## 14. Final Readiness Assessment

EscrowAI Phase 3 is **functionally complete and genuinely secure in its core controls**, but **not production-ready as-is**.

- **Build:** 8/8 pass (verified).
- **Typecheck:** 8/8 pass (verified).
- **Tests:** 28/28 pass across 5 files (verified).
- **Auth/ownership:** Implemented and tested — no route bypasses, no IDOR, no silent host fallback in verification.
- **Verification sandbox:** Genuine fail-closed Docker isolation — verified with live execution.
- **PostgreSQL:** Implemented and verified live; not activated because `DATABASE_URL` is unset.
- **Frontend bundle:** Three.js correctly lazy-loaded out of the landing chunk — verified.

**Blocking items for production:** MED-1 (demo cross-user access), MED-2 (localStorage tokens), MED-3 (no login rate limiting). These should be remediated before any deployment handling real users or sensitive data. No real-money transactions or autonomous wallet signing are implemented (consistent with safety rules).

**Overall verdict:** Phase 3 security controls are PASS at the implementation level; the system is secure-by-design for its intended demo/MVP scope but requires the MEDIUM-severity remediations above before production use.
