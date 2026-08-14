import type {
  AuditHistoryEntry,
  AuditReport,
  AuditRun,
  AuditTrend,
  BatchFixResult,
  CreatePrResponse,
  FixPatch,
  GitHubRepo,
  GitHubUser,
  SecurityAuditReport,
  StartAuditResponse,
} from '@ai-autopsy/shared';

export class ApiClient {
  constructor(private baseUrl: string) {}

  private async request<T>(path: string, options?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, options);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error((err as { error?: string }).error ?? `HTTP ${res.status}`);
    }
    return res.json() as Promise<T>;
  }

  async healthCheck(): Promise<boolean> {
    try {
      const res = await fetch(`${this.baseUrl}/health`);
      return res.ok;
    } catch {
      return false;
    }
  }

  async startAudit(repoPath: string, repoName?: string): Promise<StartAuditResponse> {
    return this.request('/audit/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoPath, repoName }),
    });
  }

  async getStatus(runId: string): Promise<AuditRun> {
    const data = await this.request<{ run: AuditRun }>(`/audit/${runId}/status`);
    return data.run;
  }

  async getReport(runId: string): Promise<AuditReport> {
    const data = await this.request<{ report: AuditReport }>(`/audit/${runId}/report`);
    return data.report;
  }

  async getHistory(repo?: string): Promise<AuditHistoryEntry[]> {
    const q = repo ? `?repo=${encodeURIComponent(repo)}` : '';
    const data = await this.request<{ history: AuditHistoryEntry[] }>(`/audit/history${q}`);
    return data.history;
  }

  async getTrend(repo: string): Promise<AuditTrend> {
    const data = await this.request<{ trend: AuditTrend }>(
      `/audit/history/trends?repo=${encodeURIComponent(repo)}`
    );
    return data.trend;
  }

  async previewFix(runId: string, issueId: string): Promise<FixPatch> {
    const data = await this.request<{ patch: FixPatch }>(
      `/audit/${runId}/fix/${issueId}/preview`,
      { method: 'POST' }
    );
    return data.patch;
  }

  async applyFix(runId: string, issueId: string): Promise<void> {
    await this.request(`/audit/${runId}/fix/${issueId}`, { method: 'POST' });
  }

  async fixAllSafe(runId: string): Promise<BatchFixResult> {
    const data = await this.request<{ result: BatchFixResult }>(
      `/audit/${runId}/fix-all-safe`,
      { method: 'POST' }
    );
    return data.result;
  }

  async startSecurityAudit(repoPath: string, repoName?: string): Promise<SecurityAuditReport> {
    const data = await this.request<{ report: SecurityAuditReport }>('/audit/security', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ repoPath, repoName }),
    });
    return data.report;
  }

  async getGitHubUser(token: string): Promise<GitHubUser> {
    const data = await this.request<{ user: GitHubUser }>('/github/user', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    return data.user;
  }

  async listGitHubRepos(token: string): Promise<GitHubRepo[]> {
    const data = await this.request<{ repos: GitHubRepo[] }>('/github/repos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    });
    return data.repos;
  }

  async createPullRequest(
    token: string,
    owner: string,
    repo: string,
    runId: string,
    baseBranch?: string
  ): Promise<CreatePrResponse> {
    const data = await this.request<{ result: CreatePrResponse }>('/github/create-pr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, owner, repo, runId, baseBranch }),
    });
    return data.result;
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
            resolve(await this.getReport(runId));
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
  const { scores, summary, stack, issues, testResults, testGeneration } = report;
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

  if (testGeneration && testGeneration.applied > 0) {
    md += `## Generated Tests\n\n${testGeneration.applied} test file(s) created.\n\n`;
  }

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
  md += `- Low: ${summary.low}\n`;
  md += `- Fixable: ${summary.fixable}\n\n`;

  for (const issue of issues.slice(0, 50)) {
    md += `### ${issue.severity.toUpperCase()} — ${issue.title}\n`;
    md += `**${issue.location.file}:${issue.location.line}**\n\n`;
    md += `${issue.description}\n\n`;
    if (issue.suggestion) md += `> ${issue.suggestion}\n\n`;
  }

  return md;
}
