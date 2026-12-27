# EscrowAI Product Specification

> Status: initial draft, pre-implementation. Scope may change as the builder is validated.

## Summary

EscrowAI is an AI-powered developer platform for Stellar. A developer describes what they
want to build, answers a short set of clarifying questions, reviews a proposed
architecture, and receives generated Soroban smart contracts (Rust) and Stellar plugins
and integrations (TypeScript) that have been compiled, tested, and checked for security
issues — together with a report of what was verified and what was not.

## Problem

Building on Stellar Soroban has a steep on-ramp: contract structure, storage and auth
patterns, Rust/Soroban toolchain setup, TypeScript client and wallet integration, and
network configuration all have to be right before a developer can ship anything useful.
General-purpose coding assistants can produce plausible code, but they do not check it
against the Soroban toolchain, they do not verify it, and they do not make the
verification results visible.

## Target users

- Developers new to Stellar who need a correct starting point for a Soroban contract or
  TypeScript integration.
- Experienced Stellar developers who want to move from an idea to a reviewed scaffold
  faster.
- Teams prototyping Stellar applications who want a specification-to-code workflow with
  a clear verification trail.

## Product principles

1. **The builder comes first.** The initial product is the AI developer builder, not a
   finished escrow application. Escrow is one possible project type, not the product.
2. **Specification before generation.** Requirements are structured and validated, and
   blocking ambiguities are clarified before code is produced.
3. **Plan before code.** The developer sees and can adjust the proposed architecture
   before generation begins.
4. **Verified, not assumed.** Generated code is compiled, tested, and security-checked.
   Results are shown honestly, including failures and gaps.
5. **Human approval for deployment.** EscrowAI prepares artifacts; a human decides
   whether and how to deploy them. The platform never holds user keys or moves funds.
6. **Grounded in Stellar.** Shared Stellar utilities and templates encode current network
   configuration and Soroban conventions rather than letting each model call guess.

## Initial scope

### In scope

1. **AI-powered smart contract development** for Stellar Soroban (Rust).
   - Capture contract requirements: functions, storage, access control, events,
     initialization, and network target.
   - Generate a Soroban contract project from a validated spec and templates.
   - Verify by compiling and running tests against the Soroban toolchain, plus security
     checks.
2. **AI-powered Stellar plugin and integration generation** (TypeScript).
   - Capture integration requirements: contract bindings, wallet interaction, network
     configuration, and plugin entry points.
   - Generate a typed TypeScript plugin/integration project.
   - Verify by type-checking, building, and running tests.
3. **Shared builder workflow.**
   - Project creation, requirement capture, clarification Q&A, architecture review,
     generation, verification report, and export.
4. **Verification reporting.**
   - A per-check report attached to every generated project, visible in the web app and
     included in exports.

### Out of scope for now

- A complete, production-ready escrow application.
- Automatic deployment, transaction signing, or any movement of funds.
- Custody of private keys or wallet secrets.
- Mainnet operations.
- A marketplace, billing system, or team collaboration features.
- Multi-language generation beyond Rust (Soroban) and TypeScript.
- Guaranteeing that generated contracts are audited or secure; verification reduces risk
  but is not an audit.

## Core user flow

1. Create a project and choose a target: Soroban contract, Stellar plugin/integration, or
   both.
2. Describe requirements; the platform validates them into a structured spec and flags
   gaps.
3. Answer clarification questions; the spec is updated.
4. Review the proposed architecture and adjust it.
5. Generate code; watch progress per artifact.
6. Review verification results: what compiled, what passed tests, what failed, what was
   flagged.
7. Export the project and its verification report. Deployment is a separate manual step
   performed by the developer.

## Functional requirements (initial)

- **FR-1 Project & spec management.** Create, read, update, and version a project spec
  validated by shared Zod schemas.
- **FR-2 Clarification.** Produce targeted questions for missing or ambiguous
  requirements; block generation on unresolved blocking questions.
- **FR-3 Architecture proposal.** Produce a reviewable plan listing contracts, plugins,
  packages, interfaces, and assumptions.
- **FR-4 Contract generation.** Produce a compilable Soroban Rust project layout
  consistent with the approved architecture and templates.
- **FR-5 Plugin generation.** Produce a type-checkable TypeScript Stellar
  plugin/integration project consistent with the approved architecture and templates.
- **FR-6 Verification.** Compile, test, and run security checks on generated output; emit
  a structured report with an overall verdict.
- **FR-7 Correction loop.** Feed verification diagnostics back into a bounded number of
  correction attempts; report unresolved failures clearly.
- **FR-8 Export.** Package generated sources, the spec, and the verification report.
- **FR-9 Provenance.** Every artifact records the spec version and generation run that
  produced it.
- **FR-10 Approval gate.** No deploy, sign, or submit action is reachable from the
  generation flow without an explicit human approval step.

## Non-functional requirements

- **Safety:** generated code is untrusted until verified; no secrets in generated output,
  logs, or client bundles; provider keys server-side only.
- **Transparency:** verification results are shown in full, including failures and
  skipped checks.
- **Portability:** AI provider is abstracted so models can be swapped without changing
  generators.
- **Determinism where possible:** templates and schema validation pin down structure;
  generation runs and their inputs are recorded.
- **Isolation:** verification executes generated code in a sandbox without credentials or
  network funds access.
- **Developer experience:** clear errors, fast feedback, and exports that build with the
  standard Rust and Node toolchains.

## Success measures (to define with early users)

- A new developer can go from a short description to a compiling, tested Soroban
  contract without manual toolchain debugging.
- A developer can generate a typed TypeScript integration against that contract.
- Users report that verification reports are trustworthy and useful for review.
- Generated projects build cleanly after export on a fresh machine.

## Risks and mitigations

- **Model hallucination of Stellar APIs.** Mitigate with templates, shared
  `stellar-core` utilities, and compilation against real toolchains.
- **Insecure generated contracts.** Mitigate with security checks and clear messaging
  that verification is not an audit; require human review before deployment.
- **False confidence from passing tests.** Mitigate by showing what was and was not
  checked, and by requiring explicit human approval to deploy.
- **Provider or model changes.** Mitigate with the `ai-engine` abstraction and recorded
  generation metadata.

## Milestones

1. **M1 — Scaffold.** Repository structure, docs, workspace configuration. *(current)*
2. **M2 — Spec and pipeline core.** Zod schemas, AI engine abstraction, clarification
   and architecture stages.
3. **M3 — Contract generation.** Soroban Rust generation plus compile/test verification.
4. **M4 — Plugin generation.** TypeScript plugin generation plus type-check/test
   verification.
5. **M5 — Builder UI and export.** End-to-end workflow in the web app, export with
   verification report.
