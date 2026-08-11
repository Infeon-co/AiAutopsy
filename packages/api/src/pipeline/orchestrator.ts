import type { AuditStage } from '@ai-autopsy/shared';
import { STAGE_LABELS } from '@ai-autopsy/shared';
import { auditStore } from '../store/audit-store';
import type { PipelineContext, ProgressCallback } from './types';

const STAGE_PERCENT: Record<AuditStage, number> = {
  queued: 0,
  scanning: 10,
  understanding: 20,
  'stack-detection': 30,
  testing: 45,
  'test-generation': 52,
  security: 58,
  dependencies: 68,
  architecture: 78,
  'code-quality': 85,
  performance: 90,
  scoring: 95,
  complete: 100,
  failed: 0,
};

export function createEmptyContext(
  runId: string,
  repoPath: string,
  repoName: string
): PipelineContext {
  return {
    runId,
    repoPath,
    repoName,
    startedAt: Date.now(),
    stack: null,
    structure: null,
    issues: [],
    testResults: null,
    testGeneration: null,
    dependencyResults: null,
    scores: null,
    report: null,
  };
}

export function updateProgress(
  runId: string,
  stage: AuditStage,
  message?: string,
  onProgress?: ProgressCallback
): void {
  const run = auditStore.updateRun(runId, {
    progress: {
      stage,
      percent: STAGE_PERCENT[stage],
      message: message ?? STAGE_LABELS[stage],
    },
  });
  if (run && onProgress) onProgress(run);
}

export async function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export type StageHandler = (ctx: PipelineContext) => Promise<void>;

export async function runPipeline(
  ctx: PipelineContext,
  stages: StageHandler[],
  stageNames: AuditStage[],
  onProgress?: ProgressCallback
): Promise<PipelineContext> {
  for (let i = 0; i < stages.length; i++) {
    const stageName = stageNames[i];
    updateProgress(ctx.runId, stageName, undefined, onProgress);
    await stages[i](ctx);
    await delay(200);
  }
  return ctx;
}
