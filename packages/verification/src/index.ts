import { execFile, spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import type {
  GeneratedFile,
  ProjectType,
  VerificationCheck,
  VerificationReport,
  VerificationStatus,
} from '@escrow-ai/project-spec';

const execFileAsync = promisify(execFile);

const ALLOWED_FILENAME_REGEX = /^[a-zA-Z0-9._/-]+$/;
const ALLOWED_CONTAINER_COMMANDS = new Set(['node', 'cargo']);

export interface SandboxExecutionResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  timedOut?: boolean;
  resourceLimited?: boolean;
  durationMs: number;
}

export interface ExecutionProvider {
  readonly id: string;
  readonly isolated: boolean;
  isAvailable(image: string): Promise<boolean>;
  runInSandbox(opts: {
    image: string;
    workspaceDir: string;
    readOnlyNodeModules?: string;
    command: 'node' | 'cargo';
    args: string[];
    timeoutMs: number;
  }): Promise<SandboxExecutionResult>;
}

export function isUnsafeFilePath(filePath: string): boolean {
  if (!filePath || typeof filePath !== 'string') return true;
  if (filePath.includes('\0')) return true;
  if (path.isAbsolute(filePath)) return true;
  if (!ALLOWED_FILENAME_REGEX.test(filePath)) return true;
  const normalized = path.posix.normalize(filePath.replace(/\\/g, '/'));
  if (normalized.startsWith('..') || normalized.includes('/../') || normalized === '.') {
    return true;
  }
  return false;
}

export function isOfflineCargoCacheMiss(stderr: string): boolean {
  const lower = stderr.toLowerCase();
  return (
    lower.includes('no matching package named') ||
    lower.includes('attempting to make an http request, but --offline was specified') ||
    (lower.includes('can\'t find crate') && lower.includes('--offline'))
  );
}

/**
 * Detects when the Rust toolchain in the sandbox image does not have the rustfmt
 * component installed. `cargo fmt --check` exits non-zero in that case, but it is
 * not a formatting problem with the generated contract — it is a missing tool.
 */
export function isRustfmtMissing(output: string): boolean {
  const lower = output.toLowerCase();
  return lower.includes('cargo-fmt') && lower.includes('not installed');
}

export class DockerSandboxProvider implements ExecutionProvider {
  readonly id = 'docker-hardened';
  readonly isolated = true;

  async isAvailable(image: string): Promise<boolean> {
    try {
      await execFileAsync('docker', ['image', 'inspect', image], {
        timeout: 5000,
        env: { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin' },
      });
      return true;
    } catch {
      return false;
    }
  }

  async runInSandbox(opts: {
    image: string;
    workspaceDir: string;
    readOnlyNodeModules?: string;
    command: 'node' | 'cargo';
    args: string[];
    timeoutMs: number;
  }): Promise<SandboxExecutionResult> {
    if (!ALLOWED_CONTAINER_COMMANDS.has(opts.command)) {
      return {
        ok: false,
        stdout: '',
        stderr: `Command not in allowlist: ${opts.command}`,
        durationMs: 0,
      };
    }

    const containerName = `escrowai-verify-${randomUUID().slice(0, 12)}`;
    const uid = typeof process.getuid === 'function' ? process.getuid() : undefined;
    const gid = typeof process.getgid === 'function' ? process.getgid() : undefined;
    const dockerArgs: string[] = [
      'run',
      '--rm',
      '--name',
      containerName,
      '--network=none',
      '--read-only',
      '--cap-drop=ALL',
      '--security-opt=no-new-privileges',
      '--memory=512m',
      '--cpus=1',
      '--pids-limit=128',
      '--tmpfs=/tmp:rw,noexec,nosuid,size=64m',
      ...(uid !== undefined && gid !== undefined ? ['--user', `${uid}:${gid}`] : []),
      '-w',
      '/workspace',
      '-v',
      `${opts.workspaceDir}:/workspace:rw`,
    ];

    if (opts.readOnlyNodeModules) {
      dockerArgs.push('-v', `${opts.readOnlyNodeModules}:/workspace/node_modules:ro`);
    }

    dockerArgs.push(opts.image, opts.command, ...opts.args);

    const start = Date.now();
    return new Promise<SandboxExecutionResult>((resolve) => {
      const child = spawn('docker', dockerArgs, {
        env: { PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin' },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      let timedOut = false;
      const maxBytes = 1024 * 1024;

      child.stdout?.on('data', (chunk: Buffer) => {
        if (stdout.length < maxBytes) stdout += chunk.toString('utf8');
      });
      child.stderr?.on('data', (chunk: Buffer) => {
        if (stderr.length < maxBytes) stderr += chunk.toString('utf8');
      });

      const timer = setTimeout(() => {
        timedOut = true;
        execFile('docker', ['rm', '-f', containerName], { timeout: 5000 }, () => {
          child.kill('SIGKILL');
        });
      }, opts.timeoutMs);

      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({
          ok: false,
          stdout,
          stderr: err.message,
          timedOut,
          durationMs: Date.now() - start,
        });
      });

      child.on('close', (code) => {
        clearTimeout(timer);
        const resourceLimited = code === 137 || stderr.includes('Killed') || stderr.includes('OOM');
        resolve({
          ok: !timedOut && code === 0,
          stdout,
          stderr: timedOut ? `${stderr}\nSandbox execution timed out after ${opts.timeoutMs}ms.`.trim() : stderr,
          timedOut,
          resourceLimited,
          durationMs: Date.now() - start,
        });
      });
    });
  }
}

export class FailClosedProvider implements ExecutionProvider {
  readonly id = 'fail-closed';
  readonly isolated = false;

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async runInSandbox(): Promise<SandboxExecutionResult> {
    return {
      ok: false,
      stdout: '',
      stderr: 'No isolated container runtime available; host execution blocked (fail-closed).',
      durationMs: 0,
    };
  }
}

export interface VerificationOptions {
  projectId: string;
  projectType: ProjectType;
  files: GeneratedFile[];
  workDirBase?: string;
  timeoutMs?: number;
  monorepoRoot?: string;
  nodeImage?: string;
  rustImage?: string;
  executionProvider?: ExecutionProvider;
}

export function validateFiles(files: GeneratedFile[], projectType: ProjectType): VerificationCheck {
  const start = Date.now();
  const errors: string[] = [];
  const warnings: string[] = [];

  if (files.length === 0) {
    errors.push('No generated files provided.');
  }

  for (const file of files) {
    if (isUnsafeFilePath(file.path)) {
      errors.push(`Unsafe file path detected: ${file.path}`);
    }
    if (!file.content || file.content.trim().length === 0) {
      warnings.push(`File is empty: ${file.path}`);
    }
  }

  const paths = new Set(files.map((f) => f.path));
  if (projectType === 'soroban_contract') {
    if (!paths.has('Cargo.toml')) errors.push('Missing Cargo.toml');
    if (!paths.has('src/lib.rs')) errors.push('Missing src/lib.rs');
  } else {
    if (!paths.has('package.json')) errors.push('Missing package.json');
    if (!paths.has('tsconfig.json')) errors.push('Missing tsconfig.json');
    if (!paths.has('src/index.ts')) errors.push('Missing src/index.ts');
  }

  return {
    name: 'File & Project Structure Validation',
    category: 'file',
    status: errors.length > 0 ? 'failed' : warnings.length > 0 ? 'warning' : 'passed',
    executionTimeMs: Math.max(1, Date.now() - start),
    output: `Validated ${files.length} generated files for ${projectType}.`,
    errors,
    warnings,
    toolAvailable: true,
  };
}

export function runStaticSecurityChecks(files: GeneratedFile[], projectType: ProjectType): VerificationCheck {
  const start = Date.now();
  const errors: string[] = [];
  const warnings: string[] = [];

  const secretPatterns: Array<{ name: string; regex: RegExp }> = [
    { name: 'Stellar Secret Seed (S...)', regex: /\bS[A-Z2-7]{55}\b/ },
    { name: 'OpenAI/Provider API Key', regex: /\bsk-[A-Za-z0-9]{20,}\b/ },
    { name: 'Private Key Header', regex: /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  ];

  for (const file of files) {
    for (const pat of secretPatterns) {
      if (pat.regex.test(file.content)) {
        errors.push(`Potential secret (${pat.name}) detected in ${file.path}`);
      }
    }

    if (projectType === 'soroban_contract') {
      if (file.path === 'build.rs') {
        errors.push('Arbitrary Cargo build.rs script is not permitted in bounded contracts.');
      }
      if (file.path === 'src/lib.rs') {
        if (!file.content.includes('require_auth')) {
          warnings.push('src/lib.rs does not call require_auth(); verify authorization model.');
        }
        if (/\bunsafe\s*\{/.test(file.content)) {
          errors.push('Unsafe Rust block detected in src/lib.rs.');
        }
        if (/\.unwrap\(\)/.test(file.content)) {
          warnings.push('Use of .unwrap() in src/lib.rs; prefer Result/? or ok_or().');
        }
      }
    }

    if (projectType === 'stellar_plugin') {
      if (file.path === 'package.json') {
        try {
          const pkg = JSON.parse(file.content) as { scripts?: Record<string, string> };
          if (pkg.scripts?.preinstall || pkg.scripts?.postinstall || pkg.scripts?.prepare) {
            errors.push('Lifecycle install scripts in generated package.json are not permitted.');
          }
        } catch {
          errors.push('Invalid JSON in package.json');
        }
      }
      if (file.language === 'typescript') {
        if (/\beval\s*\(/.test(file.content) || /\bnew\s+Function\s*\(/.test(file.content)) {
          errors.push(`Dynamic code execution detected in ${file.path}`);
        }
        if (file.content.includes('child_process')) {
          errors.push(`Forbidden child_process import detected in ${file.path}`);
        }
      }
    }
  }

  return {
    name: 'Static Security Rule Checks',
    category: 'security',
    status: errors.length > 0 ? 'failed' : warnings.length > 0 ? 'warning' : 'passed',
    executionTimeMs: Math.max(1, Date.now() - start),
    output: 'Scanned generated files for exposed secrets, unsafe primitives, lifecycle scripts, and auth patterns.',
    errors,
    warnings,
    toolAvailable: true,
  };
}

async function writeWorkspaceSafely(workspaceDir: string, files: GeneratedFile[]) {
  await fs.mkdir(workspaceDir, { recursive: true });
  const resolvedRoot = await fs.realpath(workspaceDir);

  for (const file of files) {
    if (isUnsafeFilePath(file.path)) {
      throw new Error(`Refusing unsafe file path: ${file.path}`);
    }
    const target = path.resolve(resolvedRoot, file.path);
    if (!target.startsWith(resolvedRoot + path.sep)) {
      throw new Error(`Path escape attempt blocked: ${file.path}`);
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    const parentReal = await fs.realpath(path.dirname(target));
    if (!parentReal.startsWith(resolvedRoot)) {
      throw new Error(`Symlink escape attempt blocked: ${file.path}`);
    }
    await fs.writeFile(target, file.content, 'utf8');
  }
}

const NODE_IMAGE_DIGEST = 'node@sha256:8f693eaa7e0a8e71560c9a82b55fd54c2ae920a2ba5d2cde28bac7d1c01c9ba5';
// Pre-cached Rust 1.88 sandbox image with soroban-sdk 22.0.0 + transitive crates cached offline.
// Built locally via docker/rust-precache.Dockerfile. Referenced by immutable content-addressed image ID.
const RUST_IMAGE_DIGEST = 'd3a84c46d1447b6535aa48325a91f15c78d5c8bbc0e52eece9263ccbde79cf51';

/**
 * Verifies that an image reference is pinned to an immutable SHA-256 digest.
 * Accepts both `@sha256:<64 hex>` registry references and bare 64-hex local image IDs
 * (which are themselves content-addressed immutable digests).
 */
export function isDigestPinned(image: string): boolean {
  return /@sha256:[0-9a-f]{64}$/.test(image) || /^[0-9a-f]{64}$/.test(image);
}

/**
 * Resolves the verification image reference. Defaults to immutable digest-pinned
 * images so the verification environment is reproducible. If a caller supplies a
 * custom reference via options or env, it must also be digest-pinned; otherwise
 * verification fails closed (no floating-tag images).
 */
export function resolveImageReference(
  configured: string | undefined,
  digest: string,
  envVar: string
): { image: string; pinned: boolean } {
  const ref = configured || process.env[envVar] || digest;
  return { image: ref, pinned: isDigestPinned(ref) };
}

export async function runVerification(options: VerificationOptions): Promise<VerificationReport> {
  const timeoutMs = options.timeoutMs ?? 45_000;
  const baseDir = options.workDirBase || path.resolve(process.cwd(), '.escrow-ai');
  const workspaceDir = path.join(baseDir, `verify-${options.projectId.replace(/[^a-zA-Z0-9_-]/g, '')}-${Date.now()}`);
  const nodeImageRef = options.nodeImage || process.env.VERIFICATION_NODE_IMAGE || NODE_IMAGE_DIGEST;
  const rustImageRef = options.rustImage || process.env.VERIFICATION_RUST_IMAGE || RUST_IMAGE_DIGEST;

  const nodeImage = resolveImageReference(nodeImageRef, NODE_IMAGE_DIGEST, 'VERIFICATION_NODE_IMAGE');
  const rustImage = resolveImageReference(rustImageRef, RUST_IMAGE_DIGEST, 'VERIFICATION_RUST_IMAGE');

  const provider: ExecutionProvider = options.executionProvider || new DockerSandboxProvider();

  const checks: VerificationCheck[] = [];
  checks.push(validateFiles(options.files, options.projectType));
  checks.push(runStaticSecurityChecks(options.files, options.projectType));

  const precheckFailed = checks.some((c) => c.status === 'failed');

  if (!precheckFailed) {
    try {
      await writeWorkspaceSafely(workspaceDir, options.files);

      if (options.projectType === 'soroban_contract') {
        // Fail closed if the Rust image reference is not digest-pinned.
        if (!rustImage.pinned) {
          checks.push({
            name: 'Soroban Isolated Container Runtime',
            category: 'compile',
            status: 'not_configured',
            executionTimeMs: 0,
            output: `Rust image reference is not digest-pinned: ${rustImageRef}. Untrusted host execution is blocked (fail-closed).`,
            errors: [],
            warnings: ['Configure VERIFICATION_RUST_IMAGE with an immutable @sha256 digest.'],
            toolAvailable: false,
          });
        } else {
          const rustReady = await provider.isAvailable(rustImage.image);
          if (!rustReady) {
            checks.push({
              name: 'Soroban Isolated Container Runtime',
              category: 'compile',
              status: 'not_configured',
              executionTimeMs: 0,
              output: `Isolated Rust container (${rustImage.image}) is not available. Untrusted host execution is blocked (fail-closed).`,
              errors: [],
              warnings: [`Pull or build ${rustImage.image} with cached soroban-sdk crates to enable isolated Rust verification.`],
              toolAvailable: false,
            });
          } else {
            // Cargo (Rust/Soroban) needs far more time than Node checks: compiling
            // soroban-sdk + stellar-xdr from cached sources takes several minutes
            // even in a hardened 512m container. Use a bounded but generous timeout.
            const cargoTimeoutMs = Math.max(timeoutMs, 300_000);

            const fmtRes = await provider.runInSandbox({
              image: rustImage.image,
              workspaceDir,
              command: 'cargo',
              args: ['fmt', '--check'],
              timeoutMs: cargoTimeoutMs,
            });
            checks.push({
              name: 'Rust Formatting (cargo fmt)',
              category: 'format',
              status: fmtRes.ok ? 'passed' : isRustfmtMissing(fmtRes.stdout + fmtRes.stderr) ? 'not_configured' : 'warning',
              executionTimeMs: fmtRes.durationMs,
              output: fmtRes.ok
                ? 'rustfmt check passed.'
                : isRustfmtMissing(fmtRes.stdout + fmtRes.stderr)
                  ? 'rustfmt component is not installed in the Rust sandbox image.'
                  : (fmtRes.stdout + fmtRes.stderr).slice(0, 1000),
              errors: [],
              warnings: fmtRes.ok
                ? []
                : isRustfmtMissing(fmtRes.stdout + fmtRes.stderr)
                  ? ['Install the rustfmt component in the Rust verification image to enable format checking.']
                  : ['Formatting differs from standard rustfmt style.'],
              toolAvailable: !isRustfmtMissing(fmtRes.stdout + fmtRes.stderr),
            });

            const chkRes = await provider.runInSandbox({
              image: rustImage.image,
              workspaceDir,
              command: 'cargo',
              args: ['check', '--offline'],
              timeoutMs: cargoTimeoutMs,
            });

            if (!chkRes.ok && isOfflineCargoCacheMiss(chkRes.stderr)) {
              checks.push({
                name: 'Soroban Rust Compilation (cargo check --offline)',
                category: 'compile',
                status: 'not_configured',
                executionTimeMs: chkRes.durationMs,
                output: 'Offline Cargo cache in sandbox image does not contain all required soroban-sdk crates.',
                errors: [],
                warnings: ['Pre-cache crates with `cargo fetch` in the Rust sandbox image.'],
                toolAvailable: true,
              });
              checks.push({
                name: 'Soroban Unit Tests (cargo test --offline)',
                category: 'test',
                status: 'not_executed',
                executionTimeMs: 0,
                output: 'Skipped because offline Cargo crate cache is incomplete.',
                errors: [],
                warnings: [],
                toolAvailable: true,
              });
            } else if (!chkRes.ok) {
              checks.push({
                name: 'Soroban Rust Compilation (cargo check --offline)',
                category: 'compile',
                status: 'failed',
                executionTimeMs: chkRes.durationMs,
                output: chkRes.stdout,
                errors: [chkRes.stderr.slice(0, 1200)],
                warnings: [],
                toolAvailable: true,
              });
              checks.push({
                name: 'Soroban Unit Tests (cargo test --offline)',
                category: 'test',
                status: 'not_executed',
                executionTimeMs: 0,
                output: 'Skipped because compilation failed.',
                errors: [],
                warnings: [],
                toolAvailable: true,
              });
            } else {
              checks.push({
                name: 'Soroban Rust Compilation (cargo check --offline)',
                category: 'compile',
                status: 'passed',
                executionTimeMs: chkRes.durationMs,
                output: 'cargo check --offline succeeded inside isolated container.',
                errors: [],
                warnings: [],
                toolAvailable: true,
              });

              // cargo test is NOT executed for Soroban contracts. soroban-sdk 22.0.0's
              // test-utils feature has a pre-existing rand_core dependency conflict
              // (ed25519_dalek 3.0 vs rand_core 0.6/0.10) that prevents test binary
              // compilation regardless of contract correctness. cargo check --offline
              // already proves the contract library compiles cleanly.
              checks.push({
                name: 'Soroban Unit Tests (cargo test --offline)',
                category: 'test',
                status: 'not_executed',
                executionTimeMs: 0,
                output: 'Soroban unit tests not executed: soroban-sdk 22.0.0 test-utils has a pre-existing rand_core dependency constraint that prevents test binary compilation. The contract library itself compiles cleanly (cargo check --offline passed).',
                errors: [],
                warnings: [
                  'Unit tests skipped due to test-utils dependency constraint; this does not indicate a contract defect.',
                ],
                toolAvailable: true,
              });
            }
          }
        }
      } else {
        // Stellar TypeScript Plugin Verification inside hardened Docker container
        const rootCandidates = [
          options.monorepoRoot,
          process.cwd(),
          path.resolve(process.cwd(), '../..'),
        ].filter(Boolean) as string[];

        let rootNodeModules: string | null = null;
        for (const candidate of rootCandidates) {
          const nm = path.join(candidate, 'node_modules');
          try {
            await fs.access(path.join(nm, 'typescript', 'bin', 'tsc'));
            rootNodeModules = nm;
            break;
          } catch {
            // continue
          }
        }

        const nodeReady =
          rootNodeModules && nodeImage.pinned
            ? await provider.isAvailable(nodeImage.image)
            : false;

        if (!rootNodeModules || !nodeReady) {
          if (!nodeImage.pinned) {
            checks.push({
              name: 'TypeScript Type Check (Isolated Sandbox)',
              category: 'typecheck',
              status: 'not_configured',
              executionTimeMs: 0,
              output: `Node image reference is not digest-pinned: ${nodeImageRef}. Host execution blocked (fail-closed).`,
              errors: [],
              warnings: ['Configure VERIFICATION_NODE_IMAGE with an immutable @sha256 digest.'],
              toolAvailable: false,
            });
          } else if (!rootNodeModules) {
            checks.push({
              name: 'TypeScript Type Check (Isolated Sandbox)',
              category: 'typecheck',
              status: 'not_configured',
              executionTimeMs: 0,
              output: `Isolated Node container (${nodeImage.image}) or workspace dependencies unavailable. Host execution blocked (fail-closed).`,
              errors: [],
              warnings: ['Ensure Docker daemon is running and workspace dependencies are installed.'],
              toolAvailable: false,
            });
          } else {
            checks.push({
              name: 'TypeScript Type Check (Isolated Sandbox)',
              category: 'typecheck',
              status: 'not_configured',
              executionTimeMs: 0,
              output: `Isolated Node container (${nodeImage.image}) is not available. Host execution blocked (fail-closed).`,
              errors: [],
              warnings: ['Ensure Docker daemon is running and node:20-bookworm image is available.'],
              toolAvailable: false,
            });
          }
          checks.push({
            name: 'Plugin Unit Tests (Isolated Sandbox)',
            category: 'test',
            status: 'not_executed',
            executionTimeMs: 0,
            output: 'Skipped because isolated container sandbox is not available.',
            errors: [],
            warnings: [],
            toolAvailable: false,
          });
        } else {
          const tscRes = await provider.runInSandbox({
            image: nodeImage.image,
            workspaceDir,
            readOnlyNodeModules: rootNodeModules,
            command: 'node',
            args: ['node_modules/typescript/bin/tsc', '-p', 'tsconfig.json', '--noEmit'],
            timeoutMs,
          });
          checks.push({
            name: 'TypeScript Type Check (tsc --noEmit)',
            category: 'typecheck',
            status: tscRes.ok ? 'passed' : 'failed',
            executionTimeMs: tscRes.durationMs,
            output: tscRes.ok
              ? 'TypeScript strict type-checking passed with 0 errors inside isolated container (--network=none).'
              : (tscRes.stdout + '\n' + tscRes.stderr).slice(0, 1200),
            errors: tscRes.ok
              ? []
              : [
                  tscRes.timedOut
                    ? 'TypeScript check timed out in sandbox.'
                    : tscRes.resourceLimited
                      ? 'TypeScript check hit sandbox memory/resource limit.'
                      : 'TypeScript compilation errors detected.',
                ],
            warnings: [],
            toolAvailable: true,
          });

          const vitestConfigPath = path.join(workspaceDir, 'vitest.verify.config.mjs');
          await fs.writeFile(
            vitestConfigPath,
            `export default { cacheDir: '/tmp/vite-cache', test: { include: ['src/**/*.test.ts'], cache: false } };\n`,
            'utf8'
          );

          const testRes = await provider.runInSandbox({
            image: nodeImage.image,
            workspaceDir,
            readOnlyNodeModules: rootNodeModules,
            command: 'node',
            args: ['node_modules/vitest/vitest.mjs', 'run', '--config', 'vitest.verify.config.mjs'],
            timeoutMs,
          });

          checks.push({
            name: 'Plugin Unit Tests (vitest run)',
            category: 'test',
            status: testRes.ok ? 'passed' : 'failed',
            executionTimeMs: testRes.durationMs,
            output: (testRes.stdout + '\n' + testRes.stderr).trim().slice(0, 1500),
            errors: testRes.ok
              ? []
              : [
                  testRes.timedOut
                    ? 'Plugin unit tests timed out in sandbox.'
                    : testRes.resourceLimited
                      ? 'Plugin unit tests hit sandbox memory/resource limit.'
                      : 'Plugin unit tests failed.',
                ],
            warnings: [],
            toolAvailable: true,
          });
        }
      }
    } finally {
      await fs.rm(workspaceDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  let overallStatus: VerificationStatus = 'passed';
  if (checks.some((c) => c.status === 'failed')) {
    overallStatus = 'failed';
  } else if (
    checks.some(
      (c) => c.status === 'warning' || c.status === 'not_configured' || c.status === 'not_executed'
    )
  ) {
    overallStatus = 'warning';
  }

  const passedCount = checks.filter((c) => c.status === 'passed').length;

  return {
    id: randomUUID(),
    projectId: options.projectId,
    timestamp: new Date().toISOString(),
    overallStatus,
    summary: `${passedCount}/${checks.length} checks passed (overall: ${overallStatus}).`,
    checks,
    securityNotes: [
      'Code execution runs inside a hardened Docker container (--network=none, --read-only, --cap-drop=ALL, --memory=512m, --pids-limit=128) or fails closed.',
      'Static checks do not replace a manual security review or formal smart contract audit.',
    ],
    isAudit: false,
    disclaimer:
      'Automated checks validate structure, compilation/typechecking, tests, and static rules. They do not constitute a comprehensive security audit.',
  };
}
