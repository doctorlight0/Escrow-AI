# Rust Sandbox Image Pre-Cache

The default verification Rust image (`rust@sha256:540c902e99c384163b688bbd8b5b8520e94e7731b27f7bd0eaa56ae1960627ab`, Rust 1.83.0) is **incompatible** with the `soroban-sdk = "22.0.0"` that the contract generator produces:

- Rust 1.83.0's Cargo does not support the `edition2024` feature required by soroban-sdk 22.0.0's dependency tree (Cargo >= 1.85 needed).
- The hardened sandbox runs with `--network=none`, so `cargo check/test --offline` needs all crates pre-cached in the image.
- soroban-sdk 22.x pulls `stellar-xdr`, which needs more than the sandbox's `--memory=512m` to compile offline (OOM/SIGKILL).

This directory contains a Dockerfile that builds a pre-cached Rust sandbox image from a **Rust 1.88.0** digest (which supports edition2024 and the resolved dependency tree) with soroban-sdk 22.0.0 and all transitive dependencies cached in the offline cargo registry. Registry permissions are widened so the sandbox's non-root verification user can read the cache.

## Build

```bash
docker build -f docker/rust-precache.Dockerfile -t escrowai-rust-precache:latest .
```

## Use

Point the verification at the pre-cached image via a **digest-pinned** reference (the verification fails closed on floating tags). Get the digest with:

```bash
docker inspect escrowai-rust-precache:latest --format '{{index .RepoDigests 0}}'
# or, since it is built locally (no registry push), use the image ID:
docker inspect escrowai-rust-precache:latest --format '{{.Id}}'
# then reference it as escrowai-rust-precache@sha256:<64-hex>
```

Set `VERIFICATION_RUST_IMAGE` to that digest-pinned reference. The TypeScript plugin verification uses the default Node image and works without any pre-cache.

## Known limitation

Even with the pre-cached image, soroban-sdk 22.x compiles `stellar-xdr`, which exceeds the verification's hardcoded `--memory=512m` when building from a fresh workspace (OOM/SIGKILL). To fully enable offline Rust compilation verification, the sandbox memory limit for contract compilation must be increased (a documented hardening tradeoff) or the build must use a pre-populated target directory. See `ESCROWAI_VERIFICATION_REPORT.md` for the exact observed behavior.
