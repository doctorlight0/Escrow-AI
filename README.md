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
- `apps/api` — Modular Express API with Zod validation, demo/standard auth, and in-memory demo store (+ PostgreSQL schema in `apps/api/src/db/001_initial.sql`).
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

## Security

EscrowAI implements defense-in-depth for generated code and user data:

- **Authentication:** Session-based auth with HttpOnly, SameSite=Strict cookies. CSRF protection via double-submit token for all state-changing requests. Login rate limiting (configurable via `LOGIN_RATE_LIMIT_*` env vars).
- **Demo isolation:** Each demo session gets a unique, unpredictable identity. Seeded demonstration projects are read-only for all sessions.
- **Frontend:** No bearer tokens or session data in localStorage. Server (`/auth/me`) is the source of truth for session restoration.
- **Verification sandbox:** Untrusted generated code executes inside hardened Docker containers (`--network=none`, `--read-only`, `--cap-drop=ALL`, `--memory=512m`, `--cpus=1`, `--pids-limit=128`, non-root user, no-new-privileges). Docker images are pinned to immutable SHA-256 digests. Host execution fallback is disabled (fail-closed).
- **Database:** Parameterized SQL, ownership-aware queries (`WHERE owner_id = $1`), PostgreSQL required in production mode. In-memory store only for development/demo.
- **Code generation:** Contract and plugin generators respect approved specifications and architecture plans; pattern consistency is validated between spec and architecture.

See [docs/SECURITY.md](docs/SECURITY.md) for the full security model, boundaries, and limitations.

