import { v4 as uuidv4 } from 'uuid';
import type { AuditReport, AuditRun } from '@ai-autopsy/shared';
import { saveToHistory, loadReport } from './history-store';

class AuditStore {
  private runs = new Map<string, AuditRun>();
  private reports = new Map<string, AuditReport>();

  createRun(repoPath: string, repoName: string): AuditRun {
    const run: AuditRun = {
      id: uuidv4(),
      repoPath,
      repoName,
      status: 'running',
      progress: { stage: 'queued', percent: 0, message: 'Audit queued' },
      startedAt: new Date().toISOString(),
    };
    this.runs.set(run.id, run);
    return run;
  }

  updateRun(id: string, update: Partial<AuditRun>): AuditRun | undefined {
    const run = this.runs.get(id);
    if (!run) return undefined;
    const updated = { ...run, ...update };
    if (update.progress) {
      updated.progress = { ...run.progress, ...update.progress };
    }
    this.runs.set(id, updated);
    return updated;
  }

  getRun(id: string): AuditRun | undefined {
    return this.runs.get(id);
  }

  saveReport(report: AuditReport): void {
    this.reports.set(report.runId, report);
    saveToHistory(report);
    this.updateRun(report.runId, {
      status: 'complete',
      completedAt: report.completedAt,
      progress: { stage: 'complete', percent: 100, message: 'Audit complete' },
    });
  }

  getReport(id: string): AuditReport | undefined {
    return this.reports.get(id) ?? loadReport(id) ?? undefined;
  }

  listRuns(): AuditRun[] {
    return Array.from(this.runs.values()).sort(
      (a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime()
    );
  }
}

export const auditStore = new AuditStore();
