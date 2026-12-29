import { Router } from 'express';
import {
  clarifyProject,
  createProject,
  deleteProject,
  explainCode,
  generateArchitecture,
  generateContract,
  generatePlugin,
  generateSpecification,
  getAuthChallenge,
  getFiles,
  getHealth,
  getMe,
  getProject,
  getStellarConfig,
  getVerification,
  listProjects,
  logout,
  reviewCode,
  runProjectVerification,
  updateProject,
  updateSpecification,
  verifyAuthChallenge,
} from '../controllers/projectController.js';
import { requireAuth, requireCsrf } from '../middleware/authMiddleware.js';
import { loginRateLimit } from '../middleware/rateLimiter.js';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);
apiRouter.get('/config/stellar', getStellarConfig);

// Wallet-only authentication (SEP-10). No email, password, OAuth, or demo login.
// These routes establish the session and therefore do not require CSRF.
apiRouter.get('/auth/challenge', getAuthChallenge);
apiRouter.post('/auth/verify', loginRateLimit, verifyAuthChallenge);
apiRouter.post('/auth/logout', requireAuth, requireCsrf, logout);
apiRouter.get('/auth/me', requireAuth, getMe);

// Protected Project CRUD (owner-scoped)
apiRouter.post('/projects', requireAuth, requireCsrf, createProject);
apiRouter.get('/projects', requireAuth, listProjects);
apiRouter.get('/projects/:projectId', requireAuth, getProject);
apiRouter.patch('/projects/:projectId', requireAuth, requireCsrf, updateProject);
apiRouter.delete('/projects/:projectId', requireAuth, requireCsrf, deleteProject);

// Protected AI Builder Pipeline (owner-scoped)
apiRouter.post('/projects/:projectId/clarify', requireAuth, requireCsrf, clarifyProject);
apiRouter.post('/projects/:projectId/specification', requireAuth, requireCsrf, generateSpecification);
apiRouter.patch('/projects/:projectId/specification', requireAuth, requireCsrf, updateSpecification);
apiRouter.post('/projects/:projectId/architecture', requireAuth, requireCsrf, generateArchitecture);
apiRouter.post('/projects/:projectId/generate/contract', requireAuth, requireCsrf, generateContract);
apiRouter.post('/projects/:projectId/generate/plugin', requireAuth, requireCsrf, generatePlugin);

// Protected Files & Verification (owner-scoped)
apiRouter.get('/projects/:projectId/files', requireAuth, getFiles);
apiRouter.get('/projects/:projectId/verification', requireAuth, getVerification);
apiRouter.post('/projects/:projectId/verification/run', requireAuth, requireCsrf, runProjectVerification);

// Protected AI Code Inspection
apiRouter.post('/ai/explain', requireAuth, requireCsrf, explainCode);
apiRouter.post('/ai/review', requireAuth, requireCsrf, reviewCode);
