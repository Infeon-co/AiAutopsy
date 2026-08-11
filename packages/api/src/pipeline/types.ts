import type {
  AuditIssue,
  AuditReport,
  AuditRun,
  DependencyResults,
  HealthScores,
  ProjectStructure,
  StackInfo,
  TestGenerationResults,
  TestResults,
} from '@ai-autopsy/shared';

export interface PipelineContext {
  runId: string;
  repoPath: string;
  repoName: string;
  startedAt: number;
  stack: StackInfo | null;
  structure: ProjectStructure | null;
  issues: AuditIssue[];
  testResults: TestResults | null;
  testGeneration: TestGenerationResults | null;
  dependencyResults: DependencyResults | null;
  scores: HealthScores | null;
  report: AuditReport | null;
}

export interface PipelineStage {
  name: string;
  execute: (ctx: PipelineContext) => Promise<void>;
}

export type ProgressCallback = (run: Partial<AuditRun>) => void;
