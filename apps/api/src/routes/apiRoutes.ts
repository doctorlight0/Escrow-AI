import { Router } from 'express';
import {
  clarifyProject,
  createProject,
  deleteProject,
  demoLogin,
  explainCode,
  generateArchitecture,
  generateContract,
  generatePlugin,
  generateSpecification,
  getFiles,
  getHealth,
  getMe,
  getProject,
  getVerification,
  listProjects,
  login,
  logout,
  register,
  reviewCode,
  runProjectVerification,
  updateProject,
  updateSpecification,
} from '../controllers/projectController.js';
import { requireAuth, requireCsrf } from '../middleware/authMiddleware.js';
import { loginRateLimit } from '../middleware/rateLimiter.js';

export const apiRouter = Router();

apiRouter.get('/health', getHealth);

// Public Auth routes (no CSRF — they establish the session)
apiRouter.post('/auth/register', register);
apiRouter.post('/auth/login', loginRateLimit, login);
apiRouter.post('/auth/demo', demoLogin);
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
