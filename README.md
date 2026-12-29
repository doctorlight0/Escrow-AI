# EscrowAI

EscrowAI is an AI-powered developer platform for building on the **Stellar** blockchain ecosystem. It guides developers through a structured workflow:

```text
Idea -> Clarification -> Specification -> Architecture -> Code Generation -> Verification -> Export
```

## Capabilities

1. **Soroban Smart Contract Builder (Rust + `soroban-sdk`)**
   - Bounded patterns: `escrow`, `basic_token`, `access_control`, `simple_payments`, `milestone_payments`.
   - Generates `Cargo.toml`, `src/lib.rs`, `src/test.rs`, and `README.md`.
   - Verifies via file validation, static security rules, `cargo fmt --check`, `cargo check --offline`, and `cargo test --offline` (when Soroban crates are cached).
2. **Stellar Plugin Builder (TypeScript + `@stellar/stellar-sdk`)**
   - Bounded patterns: `wallet_integration`, `account_info`, `transaction_prep`, `transaction_history`, `payment_monitoring`, `horizon_api`, `soroban_rpc`.
   - Generates `package.json`, `tsconfig.json`, `src/index.ts`, `src/index.test.ts`, and `README.md`.
   - Verifies via file validation, static security rules, `tsc --noEmit`, and `vitest run`.

## Architecture

- `apps/web` — React + Vite + Tailwind CSS + Framer Motion + Three.js (R3F) developer workspace.
- `apps/api` — Modular Express API with Zod validation, wallet-only SEP-10 Stellar authentication, and in-memory development store (+ PostgreSQL schema in `apps/api/src/db/001_initial.sql`).
- `packages/project-spec` — Canonical Zod schemas and types.
- `packages/stellar-core` — Network configs, StrKey validation, XLM/stroop helpers.
- `packages/ai-engine` — Provider-independent AI engine (`MockDemoProvider` + `OpenAICompatibleProvider`).
- `packages/contract-generator` — Bounded Soroban Rust generator.
- `packages/plugin-generator` — Bounded Stellar TypeScript plugin generator.
- `packages/verification` — Sandboxed verification and static security engine.

## Quick Start

```bash
npm install
npm run build
```

Start the API and Web app in separate terminals:

```bash
npm run dev:api
npm run dev:web
```

- Web UI: `http://localhost:5173`
- API Health: `http://localhost:4000/api/health`

### Stellar wallet authentication (SEP-10)

EscrowAI uses **wallet-only authentication** backed by Stellar SEP-10:

1. Connect Freighter on Stellar Testnet.
2. The API issues a short-lived (5 min), single-use SEP-10 challenge transaction (`GET /api/auth/challenge?account=G...`).
3. Freighter signs the challenge locally.
4. The API verifies the server signature, wallet signature, network passphrase, sequence number `0`, time bounds, and single-use nonce, then creates an HttpOnly session (`POST /api/auth/verify`).

There are no email, password, OAuth, or demo-login endpoints. Set `STELLAR_AUTH_SERVER_SECRET` (a 56-character Stellar secret seed) in production; in local development a deterministic dev signing key is derived when it is unset. Never commit a real secret.

## Testing

```bash
npm test
npm run typecheck
```

## Documentation

- [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/API.md](docs/API.md)
- [docs/SECURITY.md](docs/SECURITY.md)
- [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- [ESCROWAI_SETUP_GUIDE.md](ESCROWAI_SETUP_GUIDE.md) — install/config/run/test/troubleshooting
- [ESCROWAI_VERIFICATION_REPORT.md](ESCROWAI_VERIFICATION_REPORT.md) — dated, classified verification results (incl. honest blockers)
- [ESCROWAI_RECOVERY_MASTER_REPORT.md](ESCROWAI_RECOVERY_MASTER_REPORT.md) — recovery audit and plan
- [docker/README.md](docker/README.md) — Rust sandbox pre-cache and Soroban compilation caveats

### Recovery status (as of 2026-12-28)

- Git: initialized with an initial commit; working tree clean; no secrets committed.
- PostgreSQL: `escrowai` database provisioned with migrations 001–003; persistence and restart-survival verified. Demo/in-memory mode works independently.
- AI: `MockDemoProvider` verified; `OpenAICompatibleProvider` verified against a mock HTTP server. Live paid-provider verification is NOT VERIFIED without an API key.
- Soroban compilation inside the hardened sandbox is **VERIFIED** for `cargo check --offline` using the pre-cached Rust 1.88 image (`docker/rust-precache.Dockerfile`, image ID `d3a84c46...`) — generated contracts compile in `--network=none`, `--memory=512m` isolation. `cargo test --offline` is not executed due to a pre-existing `soroban-sdk` 22.0.0 test-utils `rand_core` dependency constraint (honestly reported as `not_executed`). `cargo fmt --check` is `not_configured` (rustfmt not installed in the sandbox image).
- TypeScript plugin verification (real `tsc` + `vitest` in the hardened sandbox) passes.

See [ESCROWAI_VERIFICATION_REPORT.md](ESCROWAI_VERIFICATION_REPORT.md) for full results and honest limitations.

## Security

EscrowAI implements defense-in-depth for generated code and user data:

- **Authentication:** Wallet-only SEP-10 Stellar authentication. Challenge transactions are single-use, expire after 5 minutes, and are verified server-side for network, sequence number `0`, time bounds, and both server + wallet signatures. Sessions use HttpOnly cookies (`SameSite=Strict` locally, `SameSite=None; Secure` for the cross-site Vercel-to-Render production setup) with a random CSRF token and double-submit protection on all state-changing requests. Authentication attempts are rate limited per IP (configurable via `LOGIN_RATE_LIMIT_*` env vars).
- **Identity isolation:** Each verified Stellar public key is its own isolated owner identity. Seeded demonstration projects are read-only for all sessions.
- **Frontend:** No bearer tokens or session data in localStorage. Server (`/auth/me`) is the source of truth for session restoration.
- **Verification sandbox:** Untrusted generated code executes inside hardened Docker containers (`--network=none`, `--read-only`, `--cap-drop=ALL`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, non-root user, no-new-privileges). Docker images are pinned to immutable SHA-256 digests. Host execution fallback is disabled (fail-closed).
- **Database:** Parameterized SQL, ownership-aware queries (`WHERE owner_id = $1`), PostgreSQL required in production mode. In-memory store only for development/demo.
- **Code generation:** Contract and plugin generators respect approved specifications and architecture plans; pattern consistency is validated between spec and architecture.

See [docs/SECURITY.md](docs/SECURITY.md) for the full security model, boundaries, and limitations.

---

## Hackathon Submission

**Project:** EscrowAI  
**Tagline:** Turn Stellar ideas into verified, exportable code — from spec to Soroban contract or TypeScript plugin in one structured workspace.

**Problem:** Developers want to build on Stellar (Soroban smart contracts, Stellar SDK plugins) but general AI chat produces unchecked, uncompilable snippets with no specification gate, no ownership model, and no verification.

**Solution:** EscrowAI is an AI-powered Stellar developer platform enforcing a structured workflow: **Idea → Clarification → Specification → Approval → Architecture → Code Generation → Verification → Export**. Every stage is Zod-validated, user-approved, and verified in isolated sandboxes before code is exported.

**Key features:**
- Soroban smart contract generator (Rust + `soroban-sdk`): escrow, basic_token, access_control, simple_payments, milestone_payments patterns — with real `cargo check` compilation inside a hardened Docker sandbox.
- Stellar TypeScript plugin generator (@stellar/stellar-sdk): wallet_integration, account_info, transaction_prep, transaction_history, payment_monitoring, horizon_api, soroban_rpc — with real `tsc` + `vitest` verification.
- AI-assisted clarification and specification (demo provider works with no API key; OpenAI-compatible provider available).
- Wallet-only Stellar SEP-10 authentication (Freighter signing + server-side signature verification), project ownership scoped by Stellar account, HttpOnly sessions, CSRF double-submit, authentication rate limiting.
- Premium 3D Stellar visual experience (React Three Fiber): landing hero network, dashboard orbital banner, workspace pipeline constellation, SVG fallbacks for WebGL-unavailable devices, reduced-motion support, and lower-detail mobile rendering.
- PostgreSQL persistence with parameterized SQL and ownership-aware queries (demo/in-memory mode works without a database).
- Honest verification reporting: file structure, static security rules, compilation, and tests — with clear pass/warning/not-configured status and no false claims.

**Stellar integration:** Generated contracts target Soroban (testnet/futurenet/local). Generated plugins use `@stellar/stellar-sdk` with StrKey validation, Horizon RPC, and Soroban RPC — no private key handling, no automatic signing or broadcast.

**Technical implementation:** React + Vite frontend, Express API, npm workspaces monorepo (6 internal packages), Zod schemas, Docker-hardened verification sandbox (digest-pinned images, `--network=none`, `--read-only`, `--cap-drop=ALL`, `--memory=512m`, fail-closed), PostgreSQL.

**Demo instructions:**
```bash
npm install
npm run dev:api    # :4000
npm run dev:web    # :5173
```
Open http://localhost:5173, click "Connect Stellar Wallet", verify a SEP-10 challenge in Freighter (Testnet), then create a Soroban contract or Stellar plugin project and walk through clarification → spec → approval → architecture → generation → verification → export. No paid AI API key or database required.

**Repository:** https://github.com/escrow-ai/escrow-ai (placeholder)  
**Live demo:** Not deployed (placeholder) — run locally with the commands above.


