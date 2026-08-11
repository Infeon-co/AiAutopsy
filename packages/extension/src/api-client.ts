import type { AuditReport, AuditRun, StartAuditResponse } from '@ai-autopsy/shared';

export class ApiClient {
  constructor(private baseUrl: string) {}

  async healthCheck(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`);
      return res.ok;
    } catch {
      return false;
    }
  }

  async startAudit(repoPath: string, repoName?: string): Promise<StartAuditResponse> {
    const res = await fetch(`${this.baseUrl}/audit/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoPath, repoName }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<StartAuditResponse>;
  }

  async getStatus(runId: string): Promise<AuditRun> {
    const res = await fetch(`${this.baseUrl}/audit/${runId}/status`);
    if (!res.ok) throw new Error(`Failed to get status: HTTP ${res.status}`);
    const data = await res.json() as { run: AuditRun };
    return data.run;
  }

  async getReport(runId: string): Promise<AuditReport> {
    const res = await fetch(`${this.baseUrl}/audit/${runId}/report`);
    if (!res.ok) throw new Error(`Failed to get report: HTTP ${res.status}`);
    const data = await res.json() as { report: AuditReport };
    return data.report;
  }

  async pollUntilComplete(
    runId: string,
    onProgress: (run: AuditRun) => void,
    intervalMs = 1000
  ): Promise<AuditReport> {
    return new Promise((resolve, reject) => {
      const poll = async () => {
        try {
          const run = await this.getStatus(runId);
          onProgress(run);

          if (run.status === 'complete') {
            const report = await this.getReport(runId);
            resolve(report);
          } else if (run.status === 'failed') {
            reject(new Error(run.error ?? 'Audit failed'));
          } else {
            setTimeout(poll, intervalMs);
          }
        } catch (err) {
          reject(err);
        }
      };
      poll();
    });
  }
}

export function reportToMarkdown(report: AuditReport): string {
  const { scores, summary, stack, issues, testResults } = report;
  const bar = (score: number) => '█'.repeat(Math.round(score / 5)) + '░'.repeat(20 - Math.round(score / 5));

  let md = `# AiAutopsy Report — ${report.repoName}\n\n`;
  md += `**Completed:** ${new Date(report.completedAt).toLocaleString()}\n`;
  md += `**Duration:** ${(report.durationMs / 1000).toFixed(1)}s\n\n`;
  md += `## Codebase Health: ${scores.overall}/100\n\n`;
  md += `\`\`\`\n`;
  md += `Overall      ${bar(scores.overall)}  ${scores.overall}\n`;
  md += `Security     ${bar(scores.security)}  ${scores.security}\n`;
  md += `Testing      ${bar(scores.testing)}  ${scores.testing}\n`;
  md += `Architecture ${bar(scores.architecture)}  ${scores.architecture}\n`;
  md += `Performance  ${bar(scores.performance)}  ${scores.performance}\n`;
  md += `Code Quality ${bar(scores.codeQuality)}  ${scores.codeQuality}\n`;
  md += `Dependencies ${bar(scores.dependencies)}  ${scores.dependencies}\n`;
  md += `\`\`\`\n\n`;
  md += `## Stack\n\n${stack.summary}\n\n`;
  md += `## Tests\n\n`;
  if (testResults.ran) {
    md += `${testResults.passed}/${testResults.total} passed (${testResults.framework})\n\n`;
  } else {
    md += `No tests run.\n\n`;
  }
  md += `## Issues (${summary.totalIssues})\n\n`;
  md += `- Critical: ${summary.critical}\n`;
  md += `- High: ${summary.high}\n`;
  md += `- Medium: ${summary.medium}\n`;
  md += `- Low: ${summary.low}\n\n`;

  for (const issue of issues.slice(0, 50)) {
    md += `### ${issue.severity.toUpperCase()} — ${issue.title}\n`;
    md += `**${issue.location.file}:${issue.location.line}**\n\n`;
    md += `${issue.description}\n\n`;
    if (issue.suggestion) md += `> ${issue.suggestion}\n\n`;
  }

  return md;
}
