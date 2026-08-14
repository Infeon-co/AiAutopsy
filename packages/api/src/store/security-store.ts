import type { SecurityAuditReport } from '@ai-autopsy/shared';

class SecurityStore {
  private reports = new Map<string, SecurityAuditReport>();

  save(report: SecurityAuditReport): void {
    this.reports.set(report.runId, report);
  }

  get(runId: string): SecurityAuditReport | undefined {
    return this.reports.get(runId);
  }
}

export const securityStore = new SecurityStore();
