export type ProjectType = 'soroban_contract' | 'stellar_plugin';
export type StellarNetwork = 'testnet' | 'futurenet' | 'local';
export type VerificationStatus = 'passed' | 'failed' | 'warning' | 'not_configured' | 'not_executed';

export interface ClarificationQuestion {
  id: string;
  question: string;
  field: string;
  required: boolean;
  options?: string[];
  answer?: string;
  resolved: boolean;
}

export interface SpecIO {
  name: string;
  type: string;
  description: string;
}

export interface ProjectSpecification {
  schemaVersion: '1.0.0';
  projectType: ProjectType;
  projectName: string;
  description: string;
  pattern: string;
  targetNetwork: StellarNetwork;
  objectives: string[];
  functionalRequirements: string[];
  nonFunctionalRequirements: string[];
  inputs: SpecIO[];
  outputs: SpecIO[];
  permissions: string[];
  dependencies: string[];
  securityRequirements: string[];
  constraints: string[];
  assumptions: string[];
  unresolvedQuestions: ClarificationQuestion[];
  approved: boolean;
  approvedAt?: string;
}

export interface ArchitecturePlan {
  summary: string;
  pattern: string;
  modules: Array<{
    name: string;
    path: string;
    responsibility: string;
    exports: string[];
  }>;
  storageLayout?: Array<{
    key: string;
    type: string;
    scope: 'instance' | 'persistent' | 'temporary';
    description: string;
  }>;
  entryPoints: Array<{
    name: string;
    params: string[];
    returns: string;
    authRequired: boolean;
    description: string;
  }>;
  securityControls: string[];
  assumptions: string[];
}

export interface GeneratedFile {
  path: string;
  content: string;
  language: 'rust' | 'toml' | 'typescript' | 'json' | 'markdown' | 'text';
  description?: string;
}

export interface VerificationCheck {
  name: string;
  category: string;
  status: VerificationStatus;
  executionTimeMs: number;
  output: string;
  errors: string[];
  warnings: string[];
  toolAvailable: boolean;
}

export interface VerificationReport {
  id: string;
  projectId: string;
  timestamp: string;
  overallStatus: VerificationStatus;
  summary: string;
  checks: VerificationCheck[];
  securityNotes: string[];
  isAudit: false;
  disclaimer: string;
}

export interface ConversationMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: string;
  workflow?: string;
  isDemo: boolean;
}

export interface ProjectActivity {
  id: string;
  timestamp: string;
  stage: string;
  message: string;
  status: 'info' | 'success' | 'warning' | 'error';
}

export interface ProjectRecord {
  id: string;
  name: string;
  type: ProjectType;
  description: string;
  mainObjective: string;
  desiredFunctionality: string[];
  technicalRequirements: string[];
  constraints: string[];
  targetNetwork: StellarNetwork;
  pattern: string;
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
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  authMode: 'standard' | 'demo';
}
