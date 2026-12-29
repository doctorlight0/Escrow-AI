import { randomUUID } from 'node:crypto';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { createAIEngine } from '@escrow-ai/ai-engine';
import { generateSorobanContract } from '@escrow-ai/contract-generator';
import { generateStellarPlugin } from '@escrow-ai/plugin-generator';
import {
  CreateProjectInputSchema,
  ProjectSpecificationSchema,
  hasUnresolvedBlockingQuestions,
} from '@escrow-ai/project-spec';
import { runVerification } from '@escrow-ai/verification';
import { isProductionRuntime, loadEnv } from '../config/env.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import {
  CSRF_COOKIE_NAME,
  CSRF_HEADER_NAME,
  SESSION_COOKIE_NAME,
  extractSessionToken,
} from '../middleware/authMiddleware.js';
import { HttpError } from '../middleware/errorHandler.js';
import { createProjectRepository } from '../repositories/projectRepository.js';
import { authService, isSystemSeedOwnerId } from '../services/authService.js';
import { Sep10Error, sep10Service } from '../services/sep10Service.js';

const env = loadEnv();
const projectRepo = createProjectRepository(env.databaseUrl);
const aiEngine = createAIEngine({
  provider: env.aiProvider,
  model: env.aiModel,
  apiKey: env.aiApiKey,
  baseUrl: env.aiBaseUrl,
  timeoutMs: env.aiTimeoutMs,
  maxTokens: env.aiMaxTokens,
});

function cookieOptions(maxAgeMs: number): string {
  // Local development goes through the same-origin Vite proxy, so Strict works.
  // Production runs the web app (Vercel) and API (Render) on different sites,
  // so browsers only store and send these cookies when they are
  // SameSite=None and Secure. CSRF protection stays enforced.
  const attributes = `Path=/; Max-Age=${maxAgeMs}`;
  return isProductionRuntime()
    ? `${attributes}; Secure; SameSite=None`
    : `${attributes}; SameSite=Strict`;
}

function setSessionCookies(
  res: Response,
  token: string,
  csrfToken: string,
  expiresAt: string
): void {
  const maxAgeMs = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  res.setHeader(
    'Set-Cookie',
    [
      `${SESSION_COOKIE_NAME}=${token}; HttpOnly; ${cookieOptions(maxAgeMs)}`,
      `${CSRF_COOKIE_NAME}=${csrfToken}; ${cookieOptions(maxAgeMs)}`,
    ]
  );
}

function clearSessionCookies(res: Response): void {
  // Must match the attributes used when the cookies were set, or browsers will
  // not delete them.
  res.setHeader(
    'Set-Cookie',
    [
      `${SESSION_COOKIE_NAME}=; HttpOnly; ${cookieOptions(0)}`,
      `${CSRF_COOKIE_NAME}=; ${cookieOptions(0)}`,
    ]
  );
}

function requireUser(req: AuthenticatedRequest) {
  if (!req.user) {
    throw new HttpError(401, 'Authentication required');
  }
  return req.user;
}

/**
 * Enforces project access rules.
 *
 * - Seeded (system) projects (ownerId === SYSTEM_SEED_OWNER_ID) are read-only
 *   for all authenticated users. No session may mutate them.
 * - User-owned projects require strict ownership (project.ownerId === ownerId)
 *   for both read and write access.
 *
 * @param writable when true, requires ownership and rejects seeded projects.
 */
async function requireProjectAccess(
  projectId: string | string[],
  ownerId: string,
  writable = false
) {
  const id = Array.isArray(projectId) ? projectId[0] : projectId;
  const project = await projectRepo.getById(id);
  if (!project) {
    throw new HttpError(404, `Project not found: ${id}`);
  }

  // Seeded demonstration projects are read-only for everyone.
  if (isSystemSeedOwnerId(project.ownerId)) {
    if (writable) {
      throw new HttpError(403, 'Forbidden: seeded demonstration projects are read-only');
    }
    return project;
  }

  // User projects require ownership.
  if (project.ownerId !== ownerId) {
    throw new HttpError(403, 'Forbidden: you do not own this project');
  }
  return project;
}

export function getHealth(_req: Request, res: Response) {
  res.json({
    ok: true,
    service: 'escrow-ai-api',
    aiProvider: aiEngine.getProviderInfo(),
    databaseConfigured: Boolean(env.databaseUrl),
    timestamp: new Date().toISOString(),
  });
}

export async function listProjects(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const projects = await projectRepo.listByOwner(user.id);
    res.json({ ok: true, projects });
  } catch (err) {
    next(err);
  }
}

export async function getProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, false);
    res.json({ ok: true, project });
  } catch (err) {
    next(err);
  }
}

export async function createProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const input = CreateProjectInputSchema.parse(req.body);
    const project = await projectRepo.create(input, user.id);
    res.status(201).json({ ok: true, project });
  } catch (err) {
    next(err);
  }
}

export async function updateProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const existing = await requireProjectAccess(req.params.projectId, user.id, true);
    const patchSchema = z.object({
      name: z.string().min(2).max(80).optional(),
      description: z.string().min(5).max(2000).optional(),
      targetNetwork: z.enum(['testnet', 'futurenet', 'local']).optional(),
    });
    const patch = patchSchema.parse(req.body);
    const updated = await projectRepo.update(existing.id, user.id, patch);
    res.json({ ok: true, project: updated });
  } catch (err) {
    next(err);
  }
}

export async function deleteProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const existing = await requireProjectAccess(req.params.projectId, user.id, true);
    await projectRepo.delete(existing.id, user.id);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
}

export async function clarifyProject(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    const bodySchema = z.object({
      answers: z.record(z.string()).optional(),
      message: z.string().optional(),
    });
    const body = bodySchema.parse(req.body || {});

    if (body.message) {
      project.conversations.push({
        id: randomUUID(),
        role: 'user',
        content: body.message,
        timestamp: new Date().toISOString(),
        workflow: 'clarify',
        isDemo: false,
      });
    }

    // Collect already-answered questions from the spec so we never repeat them.
    const existingAnswers: Record<string, string> = {};
    for (const q of project.specification?.unresolvedQuestions || []) {
      if (q.resolved && q.answer) existingAnswers[q.id] = q.answer;
    }
    Object.assign(existingAnswers, body.answers || {});

    const existingQuestions = project.specification?.unresolvedQuestions || [];

    const aiRes = await aiEngine.clarifyRequirements(
      {
        name: project.name,
        type: project.type,
        description: project.description,
        mainObjective: project.mainObjective,
        desiredFunctionality: project.desiredFunctionality,
        technicalRequirements: project.technicalRequirements,
        constraints: project.constraints,
        targetNetwork: project.targetNetwork,
        pattern: project.pattern,
      },
      existingAnswers,
      existingQuestions
    );

    // Merge, dedupe by id, apply answers, cap at 3, drop resolved.
    const byId = new Map<string, (typeof aiRes.data.questions)[number]>();
    for (const q of [...existingQuestions, ...aiRes.data.questions]) {
      if (!byId.has(q.id)) byId.set(q.id, q);
    }
    const merged = [...byId.values()].map((q) => {
      const ans = existingAnswers[q.id] || body.answers?.[q.id];
      return ans ? { ...q, answer: ans, resolved: true } : q;
    });
    const answeredIds = new Set(Object.keys(existingAnswers));
    const questions = merged
      .filter((q) => !q.resolved && !answeredIds.has(q.id))
      .slice(0, 3);

    // Keep resolved questions for history/visibility.
    const resolvedQuestions = merged.filter((q) => q.resolved);
    const finalQuestions = [...resolvedQuestions, ...questions];

    project.conversations.push({
      id: randomUUID(),
      role: 'assistant',
      content: `${aiRes.data.reasoning}\n\nIdentified ${questions.length} clarification question(s).`,
      timestamp: new Date().toISOString(),
      workflow: 'clarify',
      isDemo: aiRes.isDemo,
    });

    if (project.specification) {
      project.specification.unresolvedQuestions = finalQuestions;
      if (aiRes.data.assumptions) {
        project.specification.assumptions = Array.from(
          new Set([...(project.specification.assumptions || []), ...aiRes.data.assumptions])
        );
      }
    } else {
      // Store assumptions? spec not yet generated. Could keep in conversations only.
    }

    await projectRepo.update(project.id, user.id, {
      status: 'clarifying',
      conversations: project.conversations,
      specification: project.specification,
    });
    await projectRepo.addActivity(project.id, user.id, {
      stage: 'clarify',
      message: `Generated ${questions.length} clarification question(s).`,
      status: 'info',
    });

    res.json({
      ok: true,
      questions,
      reasoning: aiRes.data.reasoning,
      isDemo: aiRes.isDemo,
      project: await projectRepo.getById(project.id),
    });
  } catch (err) {
    next(err);
  }
}

export async function generateSpecification(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    const bodySchema = z.object({
      answers: z.record(z.string()).optional(),
    });
    const body = bodySchema.parse(req.body || {});

    const aiRes = await aiEngine.generateSpecification(
      {
        name: project.name,
        type: project.type,
        description: project.description,
        mainObjective: project.mainObjective,
        desiredFunctionality: project.desiredFunctionality,
        technicalRequirements: project.technicalRequirements,
        constraints: project.constraints,
        targetNetwork: project.targetNetwork,
        pattern: project.pattern,
      },
      body.answers || {}
    );

    const spec = aiRes.data;
    project.conversations.push({
      id: randomUUID(),
      role: 'assistant',
      content: `Generated structured specification for "${spec.projectName}" (pattern: ${spec.pattern}). Review and approve before code generation.`,
      timestamp: new Date().toISOString(),
      workflow: 'specification',
      isDemo: aiRes.isDemo,
    });

    await projectRepo.update(project.id, user.id, {
      specification: spec,
      status: 'spec_ready',
      conversations: project.conversations,
    });
    await projectRepo.addActivity(project.id, user.id, {
      stage: 'specification',
      message: 'Structured project specification generated.',
      status: 'success',
    });

    res.json({ ok: true, specification: spec, isDemo: aiRes.isDemo, project: await projectRepo.getById(project.id) });
  } catch (err) {
    next(err);
  }
}

export async function updateSpecification(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    const spec = ProjectSpecificationSchema.parse(req.body);
    if (spec.approved) {
      spec.approvedAt = spec.approvedAt || new Date().toISOString();
    }

    // Invalidate stale dependent outputs when an approved specification changes.
    const wasApproved = Boolean(project.specification?.approved);
    const prevCore = project.specification
      ? JSON.stringify({ ...project.specification, approved: undefined, approvedAt: undefined })
      : null;
    const nextCore = JSON.stringify({ ...spec, approved: undefined, approvedAt: undefined });
    const specChanged = prevCore !== null && prevCore !== nextCore;
    const invalidate = wasApproved && (specChanged || !spec.approved);

    await projectRepo.update(project.id, user.id, {
      specification: spec,
      pattern: spec.pattern,
      targetNetwork: spec.targetNetwork,
      status: spec.approved ? 'spec_ready' : project.status,
      ...(invalidate
        ? { architecture: null, files: [], verification: null, verificationHistory: project.verificationHistory, activeJob: null }
        : {}),
    });
    await projectRepo.addActivity(project.id, user.id, {
      stage: 'specification',
      message: spec.approved ? 'Specification updated and approved.' : 'Specification updated.',
      status: 'info',
    });
    res.json({ ok: true, specification: spec, project: await projectRepo.getById(project.id) });
  } catch (err) {
    next(err);
  }
}

export async function generateArchitecture(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    if (!project.specification) {
      throw new HttpError(400, 'Generate a project specification before designing architecture.');
    }

    const aiRes = await aiEngine.generateArchitecture(project.specification);
    project.conversations.push({
      id: randomUUID(),
      role: 'assistant',
      content: aiRes.data.summary,
      timestamp: new Date().toISOString(),
      workflow: 'architecture',
      isDemo: aiRes.isDemo,
    });

    await projectRepo.update(project.id, user.id, {
      architecture: aiRes.data,
      status: 'architecture_ready',
      conversations: project.conversations,
    });
    await projectRepo.addActivity(project.id, user.id, {
      stage: 'architecture',
      message: `Architecture plan generated with ${aiRes.data.modules.length} module(s).`,
      status: 'success',
    });

    res.json({ ok: true, architecture: aiRes.data, isDemo: aiRes.isDemo, project: await projectRepo.getById(project.id) });
  } catch (err) {
    next(err);
  }
}

export async function generateContract(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    if (project.type !== 'soroban_contract') {
      throw new HttpError(400, 'Contract pipeline cannot run on a stellar_plugin project.');
    }
    if (!project.specification) {
      throw new HttpError(400, 'Project specification is required before code generation.');
    }
    if (!project.specification.approved) {
      throw new HttpError(400, 'Specification must be approved before generating contract code.');
    }
    if (hasUnresolvedBlockingQuestions(project.specification)) {
      throw new HttpError(400, 'Resolve all required clarification questions before generating code.');
    }

    const job = {
      id: randomUUID(),
      projectId: project.id,
      targetType: 'soroban_contract' as const,
      status: 'running' as const,
      stage: 'generating_files' as const,
      progress: 65,
      startedAt: new Date().toISOString(),
    };
    await projectRepo.update(project.id, user.id, { activeJob: job });

    const result = generateSorobanContract(project.specification, project.architecture);

    const completedJob = {
      ...job,
      status: 'completed' as const,
      stage: 'completed' as const,
      progress: 100,
      completedAt: new Date().toISOString(),
    };

    project.conversations.push({
      id: randomUUID(),
      role: 'assistant',
      content: `Generated Soroban Rust contract (${result.pattern}) across ${result.files.length} files. Run Verification to compile and test.`,
      timestamp: new Date().toISOString(),
      workflow: 'generate_contract',
      isDemo: aiEngine.getProviderInfo().isDemo,
    });

    await projectRepo.update(project.id, user.id, {
      files: result.files,
      pattern: result.pattern,
      status: 'generated',
      activeJob: completedJob,
      conversations: project.conversations,
    });

    await projectRepo.addActivity(project.id, user.id, {
      stage: 'generation',
      message: `Generated ${result.files.length} Soroban contract files (${result.pattern}).`,
      status: 'success',
    });

    res.json({ ok: true, result, project: await projectRepo.getById(project.id) });
  } catch (err) {
    next(err);
  }
}

export async function generatePlugin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    if (project.type !== 'stellar_plugin') {
      throw new HttpError(400, 'Plugin pipeline cannot run on a soroban_contract project.');
    }
    if (!project.specification) {
      throw new HttpError(400, 'Project specification is required before code generation.');
    }
    if (!project.specification.approved) {
      throw new HttpError(400, 'Specification must be approved before generating plugin code.');
    }
    if (hasUnresolvedBlockingQuestions(project.specification)) {
      throw new HttpError(400, 'Resolve all required clarification questions before generating code.');
    }

    const job = {
      id: randomUUID(),
      projectId: project.id,
      targetType: 'stellar_plugin' as const,
      status: 'running' as const,
      stage: 'generating_files' as const,
      progress: 65,
      startedAt: new Date().toISOString(),
    };
    await projectRepo.update(project.id, user.id, { activeJob: job });

    const result = generateStellarPlugin(project.specification, project.architecture);

    const completedJob = {
      ...job,
      status: 'completed' as const,
      stage: 'completed' as const,
      progress: 100,
      completedAt: new Date().toISOString(),
    };

    project.conversations.push({
      id: randomUUID(),
      role: 'assistant',
      content: `Generated TypeScript Stellar plugin (${result.pattern}) across ${result.files.length} files. Run Verification to type-check and test.`,
      timestamp: new Date().toISOString(),
      workflow: 'generate_plugin',
      isDemo: aiEngine.getProviderInfo().isDemo,
    });

    await projectRepo.update(project.id, user.id, {
      files: result.files,
      pattern: result.pattern,
      status: 'generated',
      activeJob: completedJob,
      conversations: project.conversations,
    });

    await projectRepo.addActivity(project.id, user.id, {
      stage: 'generation',
      message: `Generated ${result.files.length} TypeScript plugin files (${result.pattern}).`,
      status: 'success',
    });

    res.json({ ok: true, result, project: await projectRepo.getById(project.id) });
  } catch (err) {
    next(err);
  }
}

export async function getFiles(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, false);
    res.json({ ok: true, files: project.files });
  } catch (err) {
    next(err);
  }
}

export async function getVerification(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, false);
    res.json({
      ok: true,
      verification: project.verification,
      history: project.verificationHistory,
    });
  } catch (err) {
    next(err);
  }
}

export async function runProjectVerification(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = requireUser(req);
    const project = await requireProjectAccess(req.params.projectId, user.id, true);
    if (project.files.length === 0) {
      throw new HttpError(400, 'No generated files to verify. Generate code first.');
    }

    const report = await runVerification({
      projectId: project.id,
      projectType: project.type,
      files: project.files,
      workDirBase: env.verificationWorkdir,
      timeoutMs: env.verificationTimeoutMs,
      monorepoRoot: path.resolve(process.cwd(), '../..'),
    });

    const history = [report, ...project.verificationHistory].slice(0, 10);
    await projectRepo.update(project.id, user.id, {
      verification: report,
      verificationHistory: history,
      status: report.overallStatus === 'passed' ? 'verified' : project.status,
    });

    await projectRepo.addActivity(project.id, user.id, {
      stage: 'verification',
      message: report.summary,
      status: report.overallStatus === 'passed' ? 'success' : report.overallStatus === 'failed' ? 'error' : 'warning',
    });

    res.json({ ok: true, report, project: await projectRepo.getById(project.id) });
  } catch (err) {
    next(err);
  }
}

export async function explainCode(req: Request, res: Response, next: NextFunction) {
  try {
    const schema = z.object({
      filePath: z.string().min(1),
      content: z.string().min(1),
      projectType: z.enum(['soroban_contract', 'stellar_plugin']).default('soroban_contract'),
    });
    const body = schema.parse(req.body);
    const explanation = await aiEngine.explainCode(body.filePath, body.content, body.projectType);
    res.json({ ok: true, ...explanation });
  } catch (err) {
    next(err);
  }
}

export async function reviewCode(req: Request, res: Response, next: NextFunction) {
  try {
    const schema = z.object({
      files: z.array(z.object({ path: z.string(), content: z.string() })).min(1),
      projectType: z.enum(['soroban_contract', 'stellar_plugin']).default('soroban_contract'),
    });
    const body = schema.parse(req.body);
    const [review, security] = await Promise.all([
      aiEngine.reviewCode(body.files, body.projectType),
      aiEngine.analyzeSecurity(body.files, body.projectType),
    ]);
    res.json({ ok: true, review: review.data, security: security.data, isDemo: review.isDemo });
  } catch (err) {
    next(err);
  }
}

export function getStellarConfig(_req: Request, res: Response) {
  res.json({
    ok: true,
    network: env.stellarNetwork,
    networkPassphrase: env.stellarNetworkPassphrase,
    auth: {
      scheme: 'sep10',
      homeDomain: env.sep10HomeDomain,
      webAuthDomain: env.sep10WebAuthDomain,
      serverAccount: sep10Service.serverAccount,
      challengeTtlSeconds: env.sep10ChallengeTtlSeconds,
    },
  });
}

export function getAuthChallenge(req: Request, res: Response, next: NextFunction) {
  try {
    const schema = z.object({ account: z.string().min(1).max(128) });
    const { account } = schema.parse(req.query);
    const challenge = sep10Service.createChallenge(account.trim());
    res.json({
      ok: true,
      transaction: challenge.transaction,
      networkPassphrase: challenge.networkPassphrase,
      homeDomain: challenge.homeDomain,
      webAuthDomain: challenge.webAuthDomain,
      expiresAt: challenge.expiresAt,
    });
  } catch (err) {
    if (err instanceof Sep10Error) {
      return next(new HttpError(400, err.message));
    }
    next(err);
  }
}

export function verifyAuthChallenge(req: Request, res: Response, next: NextFunction) {
  const limiter = (req as Request & { _loginRateLimiter?: import('../middleware/rateLimiter.js').LoginRateLimiter })._loginRateLimiter;
  const clientIp = (req as Request & { _clientIp?: string })._clientIp;
  try {
    const schema = z.object({ transaction: z.string().min(10).max(200_000) });
    const body = schema.parse(req.body);

    const { account } = sep10Service.verifyChallenge(body.transaction);
    const session = authService.issueWalletSession(account);

    if (limiter && clientIp) {
      limiter.reset(clientIp);
    }

    setSessionCookies(res, session.token, session.csrfToken, session.expiresAt);
    res.json({ ok: true, user: session.user, csrfToken: session.csrfToken });
  } catch (err) {
    if (err instanceof Sep10Error) {
      if (limiter && clientIp) {
        const limited = limiter.recordFailure(clientIp);
        if (limited) {
          res.set('Retry-After', String(Math.ceil(limited.retryAfterMs / 1000)));
          return res.status(429).json({
            ok: false,
            error: 'Too many authentication attempts. Please try again later.',
            retryAfterMs: limited.retryAfterMs,
          });
        }
      }
      return next(new HttpError(401, err.message));
    }
    next(err);
  }
}

export function logout(req: Request, res: Response) {
  const token = extractSessionToken(req);
  if (token) {
    authService.invalidateSession(token);
  }
  clearSessionCookies(res);
  res.json({ ok: true });
}

export function getMe(req: AuthenticatedRequest, res: Response) {
  const user = requireUser(req);
  // Return the session-bound CSRF token so the web client can restore its
  // in-memory token after a refresh. Cross-site JavaScript cannot read the
  // host-only escrowai_csrf cookie set by the API domain.
  const csrfToken = authService.getSessionCsrfToken(req.authToken);
  return res.json({ ok: true, user, csrfToken });
}
