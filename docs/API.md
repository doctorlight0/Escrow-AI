# EscrowAI REST API

Base URL: `http://localhost:4000/api`

## Authentication & Ownership Rules

- All `/api/projects*` and `/api/ai/*` endpoints require `Authorization: Bearer <token>`. Unauthenticated requests return `401 Unauthorized`.
- Sessions are issued with a 24-hour TTL and invalidated via `POST /api/auth/logout`.
- Every project has an `ownerId`. Accessing, modifying, generating, or deleting another user's project returns `403 Forbidden`.
- Demo Mode (`POST /api/auth/demo`, controllable via `DEMO_MODE=false`) issues a session scoped exclusively to `demo-developer` and cannot access registered users' projects.

## Health & Auth

- `GET /api/health` — Returns service status, active AI provider info (`isDemo`), and DB status.
- `POST /api/auth/demo` — Creates a clearly-labelled Demo Developer session token.
- `POST /api/auth/register` — Registers a standard email/password user (`scrypt` hashed).
- `POST /api/auth/login` — Authenticates an email/password user.
- `POST /api/auth/logout` — Invalidates the current Bearer session token.
- `GET /api/auth/me` — Returns current session user from `Authorization: Bearer <token>`.

## Projects

- `GET /api/projects` — List all projects (pre-seeded with 2 demo projects on startup).
- `POST /api/projects` — Create a new project (`soroban_contract` or `stellar_plugin`).
- `GET /api/projects/:projectId` — Retrieve full project record.
- `PATCH /api/projects/:projectId` — Update project metadata.
- `DELETE /api/projects/:projectId` — Delete a project.

## AI Builder Pipeline

- `POST /api/projects/:projectId/clarify` — Run clarification workflow and record Q&A.
- `POST /api/projects/:projectId/specification` — Generate structured Zod specification.
- `PATCH /api/projects/:projectId/specification` — Edit and/or approve specification.
- `POST /api/projects/:projectId/architecture` — Generate modular architecture plan.
- `POST /api/projects/:projectId/generate/contract` — Generate Soroban Rust files (requires `soroban_contract` + approved spec).
- `POST /api/projects/:projectId/generate/plugin` — Generate Stellar TypeScript files (requires `stellar_plugin` + approved spec).

## Files, Verification & Inspection

- `GET /api/projects/:projectId/files` — List generated files.
- `GET /api/projects/:projectId/verification` — Get latest verification report and history.
- `POST /api/projects/:projectId/verification/run` — Execute isolated verification checks.
- `POST /api/ai/explain` — Explain a generated file.
- `POST /api/ai/review` — Run AI code review and static security summary.
