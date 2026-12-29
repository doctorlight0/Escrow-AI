# EscrowAI Security Model & Limitations

## Core Principles

1. **Generated code is untrusted.** AI-generated smart contracts and plugins are treated as proposals until compiled, tested, and reviewed by a human developer.
2. **Verification is not an audit.** Passing `cargo check`, `cargo test`, `tsc`, `vitest`, or static rule checks does **not** guarantee a contract is free of economic, logic, or reentrancy vulnerabilities. Every verification report sets `isAudit: false` and carries an explicit disclaimer.
3. **No automatic deployment or key custody.** EscrowAI never holds user private keys (`S...`), never signs Stellar transactions, and never deploys contracts automatically.
4. **Server-side AI credentials.** `AI_PROVIDER_API_KEY` is read exclusively by `apps/api` and is never exposed to `apps/web`, project records, or API responses.
5. **Hardened Container Verification Sandbox.** Untrusted generated code (`tsc`, `vitest`, `cargo`) is executed via `DockerSandboxProvider` inside a hardened OCI container (`--network=none`, `--read-only`, `--cap-drop=ALL`, `--security-opt=no-new-privileges`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, `--tmpfs=/tmp:rw,noexec,nosuid,size=64m`).
   - Host execution fallback is **disabled (fail-closed)**: if the required container runtime or image (`node:20-bookworm` or `rust:1.83-slim`) is unavailable, verification reports `not_configured` instead of executing untrusted code on the host.
   - `node_modules` for TypeScript verification is mounted read-only (`:ro`).
   - File paths are validated against traversal (`..`), absolute paths, null bytes, symlinks, and shell metacharacters.

## Static Security Checks

The verification engine (`packages/verification`) scans generated files for:
- Exposed Stellar secret seeds (`S[A-Z2-7]{55}`), API keys (`sk-...`), or PEM private key headers.
- Soroban contracts: `build.rs` scripts (blocked), presence of `require_auth`, `unsafe` blocks, and `.unwrap()` calls.
- TypeScript plugins: `package.json` lifecycle scripts (`preinstall`/`postinstall`/`prepare` blocked), `eval()`, `new Function()`, and `child_process` usage (blocked).

## Authentication & Session Security

- **Session cookies:** Session tokens are issued in `HttpOnly` cookies (`escrowai_session`). `SameSite=Strict` is used in local development. In production the web app (Vercel) and API (Render) are on different sites, so the cookies are `SameSite=None; Secure`; the browser still requires HTTPS and the CSRF double-submit token. Tokens are never stored in `localStorage` or accessible to JavaScript.
- **CSRF protection:** All state-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) authenticated via session cookie require a matching `X-CSRF-Token` header and `escrowai_csrf` cookie (double-submit pattern). Bearer-authenticated API clients are exempt.
- **Login rate limiting:** `/auth/login` is rate-limited per client IP. Exceeding the configured threshold returns HTTP 429 with `Retry-After`. Thresholds are configurable via `LOGIN_RATE_LIMIT_MAX_ATTEMPTS`, `LOGIN_RATE_LIMIT_WINDOW_MS`, and `LOGIN_RATE_LIMIT_BLOCK_MS` (defaults: 5 attempts per 15 minutes, 15-minute block).
- **Demo isolation:** Each demo session receives a unique, unpredictable identity (`demo-<hex>`). Seeded demonstration projects (owned by `demo-developer`) are read-only for all sessions. No session can impersonate the seed owner or another demo user.
- **Session lifecycle:** Sessions expire after a configurable TTL (default 24h). Expired sessions are evicted on access. Logout invalidates the session and clears cookies.
- **Frontend session restoration:** The frontend validates sessions with the server (`/auth/me`) on mount; it does not treat `localStorage` as authoritative.

## Database Security

- **Production PostgreSQL:** Production mode (`NODE_ENV=production`) requires `DATABASE_URL`. The application does not silently fall back to in-memory storage in production.
- **Parameterized queries:** All SQL uses parameterized `$n` placeholders; no dynamic string concatenation.
- **Ownership-aware queries:** All project queries filter by `owner_id` (`WHERE owner_id = $1` for list, `WHERE id = $1 AND owner_id = $2` for update/delete).
- **Ownership consolidation:** Migration `003_consolidate_ownership.sql` consolidates the legacy `user_id` and `owner_id` columns into a single canonical `owner_id` field. `user_id` is retained for backward compatibility but is not referenced by application code.
- **In-memory fallback:** Development/demo mode uses an in-memory store when `DATABASE_URL` is unset. This is intentional and not used in production.

## Verification Image Integrity

- Verification Docker images are pinned to immutable SHA-256 digests:
  - Node: `node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5`
  - Rust: `rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab`
- Floating tags (e.g. `node:20-bookworm`, `latest`) are rejected. Verification fails closed if a non-digest-pinned image reference is configured.
- Image digests should be re-verified and updated when new base image versions are adopted.

## Limitations

- The in-memory rate limiter is per-process. Multi-instance production deployments should use a shared store (e.g. Redis) for rate limiting.
- Demo mode uses in-memory storage; demo data is lost on server restart.
- Verification is automated tooling, not a formal security audit.
