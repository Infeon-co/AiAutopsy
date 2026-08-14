import fs from 'fs';
import path from 'path';
import type { AuditStage } from '@ai-autopsy/shared';
import { auditStore } from '../store/audit-store';
import {
  createEmptyContext,
  runPipeline,
  updateProgress,
} from './orchestrator';

// Stage handlers are wired in by scanner modules (feat/stack-detection + feat/health-report)
let stageHandlers: Array<(ctx: import('./types').PipelineContext) => Promise<void>> = [];
let stageNames: AuditStage[] = [];

export function registerPipelineStages(
  handlers: Array<(ctx: import('./types').PipelineContext) => Promise<void>>,
  names: AuditStage[]
): void {
  stageHandlers = handlers;
  stageNames = names;
}

export async function runAudit(
  runId: string,
  repoPath: string,
  repoName: string
): Promise<void> {
  if (!fs.existsSync(repoPath)) {
    throw new Error(`Repository path does not exist: ${repoPath}`);
  }

  const ctx = createEmptyContext(runId, repoPath, repoName);

  updateProgress(runId, 'scanning', `Scanning ${repoName}...`);

  if (stageHandlers.length === 0) {
    throw new Error('No pipeline stages registered');
  }

  await runPipeline(ctx, stageHandlers, stageNames);

  if (ctx.report) {
    auditStore.saveReport(ctx.report);
  } else {
    throw new Error('Pipeline completed without generating a report');
  }
}

export function getRepoFileTree(repoPath: string, maxDepth = 4): string[] {
  const files: string[] = [];

  function walk(dir: string, depth: number): void {
    if (depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.env.example') continue;
      if (['node_modules', 'dist', 'build', '.git', 'coverage', 'out', 'audit-runs', '.tmp'].includes(entry.name)) {
        continue;
      }

      const fullPath = path.join(dir, entry.name);
      const relative = path.relative(repoPath, fullPath).replace(/\\/g, '/');

      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else {
        files.push(relative);
      }
    }
  }

  walk(repoPath, 0);
  return files;
}

export function readFileSafe(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, 'utf-8');
  } catch {
    return null;
  }
}

export function findFiles(repoPath: string, pattern: RegExp): string[] {
  return getRepoFileTree(repoPath).filter((f) => pattern.test(f));
}
