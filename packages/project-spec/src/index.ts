import { z } from 'zod';

export const ProjectTypeSchema = z.enum(['soroban_contract', 'stellar_plugin']);
export type ProjectType = z.infer<typeof ProjectTypeSchema>;

export const ContractPatternSchema = z.enum([
  'escrow',
  'basic_token',
  'access_control',
  'simple_payments',
  'milestone_payments',
]);
export type ContractPattern = z.infer<typeof ContractPatternSchema>;

export const PluginPatternSchema = z.enum([
  'wallet_integration',
  'account_info',
  'transaction_prep',
  'transaction_history',
  'payment_monitoring',
  'horizon_api',
  'soroban_rpc',
]);
export type PluginPattern = z.infer<typeof PluginPatternSchema>;

export const StellarNetworkSchema = z.enum(['testnet', 'futurenet', 'local']);
export type StellarNetwork = z.infer<typeof StellarNetworkSchema>;

export const ClarificationQuestionSchema = z.object({
  id: z.string(),
  question: z.string(),
  field: z.string(),
  required: z.boolean().default(true),
  options: z.array(z.string()).optional(),
  answer: z.string().optional(),
  resolved: z.boolean().default(false),
});
export type ClarificationQuestion = z.infer<typeof ClarificationQuestionSchema>;

export const SpecIOSchema = z.object({
  name: z.string(),
  type: z.string(),
  description: z.string(),
});
export type SpecIO = z.infer<typeof SpecIOSchema>;

export const ProjectSpecificationSchema = z.object({
  schemaVersion: z.literal('1.0.0').default('1.0.0'),
  projectType: ProjectTypeSchema,
  projectName: z.string().min(2).max(80),
  description: z.string().min(5),
  pattern: z.union([ContractPatternSchema, PluginPatternSchema]),
  targetNetwork: StellarNetworkSchema.default('testnet'),
  objectives: z.array(z.string()).default([]),
  functionalRequirements: z.array(z.string()).default([]),
  nonFunctionalRequirements: z.array(z.string()).default([]),
  inputs: z.array(SpecIOSchema).default([]),
  outputs: z.array(SpecIOSchema).default([]),
  permissions: z.array(z.string()).default([]),
  dependencies: z.array(z.string()).default([]),
  securityRequirements: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
  unresolvedQuestions: z.array(ClarificationQuestionSchema).default([]),
  approved: z.boolean().default(false),
  approvedAt: z.string().optional(),
});
export type ProjectSpecification = z.infer<typeof ProjectSpecificationSchema>;

export const ArchitectureModuleSchema = z.object({
  name: z.string(),
  path: z.string(),
  responsibility: z.string(),
  exports: z.array(z.string()).default([]),
});

export const StorageEntrySchema = z.object({
  key: z.string(),
  type: z.string(),
  scope: z.enum(['instance', 'persistent', 'temporary']),
  description: z.string(),
});

export const EntryPointSchema = z.object({
  name: z.string(),
  params: z.array(z.string()).default([]),
  returns: z.string(),
  authRequired: z.boolean().default(false),
  description: z.string(),
});

export const ArchitecturePlanSchema = z.object({
  summary: z.string(),
  pattern: z.string(),
  modules: z.array(ArchitectureModuleSchema).default([]),
  storageLayout: z.array(StorageEntrySchema).optional(),
  entryPoints: z.array(EntryPointSchema).default([]),
  securityControls: z.array(z.string()).default([]),
  assumptions: z.array(z.string()).default([]),
});
export type ArchitecturePlan = z.infer<typeof ArchitecturePlanSchema>;

export const FileLanguageSchema = z.enum([
  'rust',
  'toml',
  'typescript',
  'json',
  'markdown',
  'text',
]);
export type FileLanguage = z.infer<typeof FileLanguageSchema>;

export const GeneratedFileSchema = z.object({
  path: z.string(),
  content: z.string(),
  language: FileLanguageSchema,
  description: z.string().optional(),
});
export type GeneratedFile = z.infer<typeof GeneratedFileSchema>;

export const VerificationStatusSchema = z.enum([
  'passed',
  'failed',
  'warning',
  'not_configured',
  'not_executed',
]);
export type VerificationStatus = z.infer<typeof VerificationStatusSchema>;

export const VerificationCheckSchema = z.object({
  name: z.string(),
  category: z.enum(['file', 'schema', 'format', 'compile', 'typecheck', 'test', 'security', 'dependency']),
  status: VerificationStatusSchema,
  executionTimeMs: z.number().nonnegative(),
  output: z.string(),
  errors: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  toolAvailable: z.boolean(),
});
export type VerificationCheck = z.infer<typeof VerificationCheckSchema>;

export const VerificationReportSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  timestamp: z.string(),
  overallStatus: VerificationStatusSchema,
  summary: z.string(),
  checks: z.array(VerificationCheckSchema),
  securityNotes: z.array(z.string()).default([]),
  isAudit: z.literal(false).default(false),
  disclaimer: z
    .string()
    .default(
      'Automated checks validate structure, compilation/typechecking, tests, and static rules. They do not constitute a comprehensive security audit.'
    ),
});
export type VerificationReport = z.infer<typeof VerificationReportSchema>;

export const GenerationStageSchema = z.enum([
  'idle',
  'understanding_requirements',
  'preparing_specification',
  'designing_architecture',
  'generating_files',
  'running_validation',
  'preparing_report',
  'completed',
  'failed',
]);
export type GenerationStage = z.infer<typeof GenerationStageSchema>;

export const GenerationJobSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  targetType: ProjectTypeSchema,
  status: z.enum(['queued', 'running', 'completed', 'failed']),
  stage: GenerationStageSchema,
  progress: z.number().min(0).max(100),
  startedAt: z.string(),
  completedAt: z.string().optional(),
  error: z.string().optional(),
});
export type GenerationJob = z.infer<typeof GenerationJobSchema>;

export const ProjectActivitySchema = z.object({
  id: z.string(),
  timestamp: z.string(),
  stage: z.string(),
  message: z.string(),
  status: z.enum(['info', 'success', 'warning', 'error']),
});
export type ProjectActivity = z.infer<typeof ProjectActivitySchema>;

export const ConversationMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant', 'system']),
  content: z.string(),
  timestamp: z.string(),
  workflow: z.string().optional(),
  isDemo: z.boolean().default(false),
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

export const CreateProjectInputSchema = z.object({
  name: z.string().min(2).max(80),
  type: ProjectTypeSchema,
  description: z.string().min(10).max(2000),
  mainObjective: z.string().min(5).max(500),
  desiredFunctionality: z.array(z.string().min(2)).min(1),
  technicalRequirements: z.array(z.string()).default([]),
  constraints: z.array(z.string()).default([]),
  targetNetwork: StellarNetworkSchema.default('testnet'),
  pattern: z.union([ContractPatternSchema, PluginPatternSchema]).optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export interface ProjectRecord {
  id: string;
  ownerId: string;
  name: string;
  type: ProjectType;
  description: string;
  mainObjective: string;
  desiredFunctionality: string[];
  technicalRequirements: string[];
  constraints: string[];
  targetNetwork: StellarNetwork;
  pattern: ContractPattern | PluginPattern;
  status: 'draft' | 'clarifying' | 'spec_ready' | 'architecture_ready' | 'generated' | 'verified';
  createdAt: string;
  updatedAt: string;
  specification: ProjectSpecification | null;
  architecture: ArchitecturePlan | null;
  files: GeneratedFile[];
  verification: VerificationReport | null;
  verificationHistory: VerificationReport[];
  conversations: ConversationMessage[];
  activities: ProjectActivity[];
  activeJob: GenerationJob | null;
}

export function hasUnresolvedBlockingQuestions(spec: ProjectSpecification): boolean {
  return spec.unresolvedQuestions.some((q) => q.required && !q.resolved);
}

export function inferPatternFromInput(
  type: ProjectType,
  text: string
): ContractPattern | PluginPattern {
  const lower = text.toLowerCase();
  if (type === 'soroban_contract') {
    if (lower.includes('milestone')) return 'milestone_payments';
    if (lower.includes('token') || lower.includes('mint') || lower.includes('asset')) {
      return 'basic_token';
    }
    if (lower.includes('access') || lower.includes('role') || lower.includes('admin') || lower.includes('rbac')) {
      return 'access_control';
    }
    if (lower.includes('payment') || lower.includes('split') || lower.includes('transfer')) {
      return 'simple_payments';
    }
    return 'escrow';
  }

  if (lower.includes('wallet') || lower.includes('freighter') || lower.includes('connect')) {
    return 'wallet_integration';
  }
  if (lower.includes('history') || lower.includes('past transaction')) {
    return 'transaction_history';
  }
  if (lower.includes('monitor') || lower.includes('stream') || lower.includes('watch')) {
    return 'payment_monitoring';
  }
  if (lower.includes('soroban') || lower.includes('rpc') || lower.includes('contract call')) {
    return 'soroban_rpc';
  }
  if (lower.includes('horizon')) {
    return 'horizon_api';
  }
  if (lower.includes('account') || lower.includes('balance')) {
    return 'account_info';
  }
  return 'transaction_prep';
}
