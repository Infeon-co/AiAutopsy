/** Severity levels for audit issues */
export type IssueSeverity = 'critical' | 'high' | 'medium' | 'low';

/** Categories matching the 8 audit modules */
export type IssueCategory =
  | 'bugs'
  | 'security'
  | 'testing'
  | 'dependencies'
  | 'architecture'
  | 'code-quality'
  | 'performance';

/** Pipeline stage identifiers */
export type AuditStage =
  | 'queued'
  | 'scanning'
  | 'understanding'
  | 'stack-detection'
  | 'testing'
  | 'test-generation'
  | 'security'
  | 'dependencies'
  | 'architecture'
  | 'code-quality'
  | 'performance'
  | 'scoring'
  | 'complete'
  | 'failed';

export interface IssueLocation {
  file: string;
  line: number;
  column?: number;
  endLine?: number;
}

export interface AuditIssue {
  id: string;
  severity: IssueSeverity;
  category: IssueCategory;
  title: string;
  description: string;
  location: IssueLocation;
  suggestion?: string;
  fixable: boolean;
  ruleId?: string;
}

export interface StackInfo {
  languages: string[];
  frameworks: string[];
  packageManager: string | null;
  testFramework: string | null;
  database: string | null;
  buildTool: string | null;
  detectedFrom: string[];
  summary: string;
}

export interface ProjectStructure {
  frontend: string[];
  backend: string[];
  database: string[];
  tests: string[];
  config: string[];
  other: string[];
}

export interface TestResults {
  framework: string | null;
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  coverage: number | null;
  durationMs: number;
  output: string;
  ran: boolean;
}

export interface DependencyResults {
  total: number;
  outdated: number;
  vulnerable: number;
  unused: number;
  issues: AuditIssue[];
}

export interface HealthScores {
  overall: number;
  security: number;
  testing: number;
  architecture: number;
  performance: number;
  codeQuality: number;
  dependencies: number;
}

export interface AuditProgress {
  stage: AuditStage;
  percent: number;
  message: string;
}

export interface AuditRun {
  id: string;
  repoPath: string;
  repoName: string;
  status: 'running' | 'complete' | 'failed';
  progress: AuditProgress;
  startedAt: string;
  completedAt?: string;
  error?: string;
}

export interface GeneratedTest {
  file: string;
  targetFunction: string;
  targetFile: string;
  content: string;
  applied: boolean;
}

export interface TestGenerationResults {
  generated: GeneratedTest[];
  totalGenerated: number;
  applied: number;
}

export interface AuditReport {
  runId: string;
  repoName: string;
  completedAt: string;
  durationMs: number;
  stack: StackInfo;
  structure: ProjectStructure;
  scores: HealthScores;
  issues: AuditIssue[];
  testResults: TestResults;
  dependencyResults: DependencyResults;
  testGeneration?: TestGenerationResults;
  summary: {
    totalIssues: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    fixable: number;
  };
}

export interface FixPatch {
  issueId: string;
  file: string;
  original: string;
  fixed: string;
  line: number;
}

export interface FixResult {
  success: boolean;
  issueId: string;
  patch?: FixPatch;
  error?: string;
}

export interface BatchFixResult {
  applied: FixResult[];
  skipped: string[];
  branch?: string;
  testsPassed?: boolean;
  testOutput?: string;
}

export interface AuditHistoryEntry {
  runId: string;
  repoName: string;
  completedAt: string;
  scores: HealthScores;
  summary: AuditReport['summary'];
}

export interface AuditTrend {
  repoName: string;
  entries: AuditHistoryEntry[];
  scoreDelta: number;
  issueDelta: number;
}

export interface GitHubRepo {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  defaultBranch: string;
  url: string;
}

export interface GitHubUser {
  login: string;
  avatarUrl: string;
}

export interface CreatePrRequest {
  runId: string;
  token: string;
  owner: string;
  repo: string;
  baseBranch?: string;
}

export interface CreatePrResponse {
  prUrl: string;
  branch: string;
  fixesApplied: number;
}

export interface GitHubWebhookPayload {
  ref: string;
  repository: { full_name: string; clone_url: string; default_branch: string };
  commits: Array<{ id: string; message: string }>;
}

export interface SecurityCheck {
  id: string;
  name: string;
  status: 'pass' | 'fail' | 'warn';
  description: string;
}

export interface SecurityAuditReport {
  runId: string;
  repoName: string;
  completedAt: string;
  durationMs: number;
  score: number;
  passed: boolean;
  issues: AuditIssue[];
  checks: SecurityCheck[];
  summary: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    secrets: number;
    vulnerabilities: number;
    dependencyVulns: number;
    fixable: number;
    failedChecks: number;
  };
}

export interface StartSecurityAuditResponse {
  runId: string;
  status: 'running' | 'complete';
  report?: SecurityAuditReport;
}

export interface StartAuditRequest {
  repoPath: string;
  repoName?: string;
}

export interface StartAuditResponse {
  runId: string;
  status: 'running';
}

export interface AuditStatusResponse {
  run: AuditRun;
}

export interface AuditReportResponse {
  report: AuditReport;
}

export const AUDIT_STAGES: AuditStage[] = [
  'queued',
  'scanning',
  'understanding',
  'stack-detection',
  'testing',
  'test-generation',
  'security',
  'dependencies',
  'architecture',
  'code-quality',
  'performance',
  'scoring',
  'complete',
];

export const STAGE_LABELS: Record<AuditStage, string> = {
  queued: 'Queued',
  scanning: 'Scanning repository',
  understanding: 'Understanding codebase',
  'stack-detection': 'Detecting stack',
  testing: 'Running tests',
  'test-generation': 'Generating tests',
  security: 'Security scan',
  dependencies: 'Analyzing dependencies',
  architecture: 'Checking architecture',
  'code-quality': 'Analyzing code quality',
  performance: 'Performance analysis',
  scoring: 'Calculating health score',
  complete: 'Complete',
  failed: 'Failed',
};

/** Rule IDs that are safe for automatic batch fixing */
export const SAFE_FIX_RULES = ['BUG003', 'BUG005', 'PERF003', 'SEC-ENV'] as const;

export const CATEGORY_ICONS: Record<IssueCategory, string> = {
  bugs: '🐛',
  security: '🔐',
  testing: '🧪',
  dependencies: '📦',
  architecture: '🏗️',
  'code-quality': '📊',
  performance: '⚡',
};

export const SEVERITY_COLORS: Record<IssueSeverity, string> = {
  critical: '#dc2626',
  high: '#ea580c',
  medium: '#ca8a04',
  low: '#2563eb',
};
