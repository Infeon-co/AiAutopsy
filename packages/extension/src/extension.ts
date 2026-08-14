import * as vscode from 'vscode';
import * as path from 'path';
import type { AuditHistoryEntry, AuditReport, AuditRun, AuditTrend, GitHubUser, SecurityAuditReport } from '@ai-autopsy/shared';
import { ApiClient, reportToMarkdown } from './api-client';
import { SidebarProvider } from './sidebar-provider';
import { getGitHubToken, getGitHubTokenSilent, parseGitHubRemote } from './github-auth';

let lastReport: AuditReport | undefined;
let lastRunId: string | undefined;
let sidebarProvider: SidebarProvider;

function getClient(): ApiClient {
  const apiUrl = vscode.workspace.getConfiguration('aiAutopsy').get<string>('apiUrl') ?? 'http://127.0.0.1:3847';
  return new ApiClient(apiUrl);
}

export function activate(context: vscode.ExtensionContext): void {
  sidebarProvider = new SidebarProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SidebarProvider.viewType, sidebarProvider)
  );

  const commands: Array<[string, (...args: unknown[]) => void | Promise<void>]> = [
    ['aiAutopsy.fullAudit', () => runFullAudit(context)],
    ['aiAutopsy.securityAudit', () => runSecurityAudit()],
    ['aiAutopsy.connectGitHub', () => connectGitHub()],
    ['aiAutopsy.viewReport', () => viewLastReport()],
    ['aiAutopsy.openIssue', (payload: unknown) => openIssueLocation(payload as { file: string; line: number })],
    ['aiAutopsy.exportReport', () => exportReport()],
    ['aiAutopsy.fixIssue', (payload: unknown) => fixIssue(payload as { runId: string; issueId: string })],
    ['aiAutopsy.fixAllSafe', () => fixAllSafe()],
    ['aiAutopsy.createPr', () => createPullRequest()],
  ];

  for (const [id, handler] of commands) {
    context.subscriptions.push(vscode.commands.registerCommand(id, handler));
  }

  refreshIdleState();
}

async function refreshIdleState(): Promise<void> {
  const client = getClient();
  const connected = await client.healthCheck();
  const repoName = getWorkspaceName();
  let githubUser: GitHubUser | undefined;
  let history: AuditHistoryEntry[] = [];
  let trend: AuditTrend | undefined;

  const token = await getGitHubTokenSilent();
  if (token && connected) {
    try {
      githubUser = await client.getGitHubUser(token);
    } catch { /* not connected */ }
  }

  if (connected && repoName) {
    try {
      history = await client.getHistory(repoName);
      if (history.length >= 2) {
        trend = await client.getTrend(repoName);
      }
    } catch { /* no history yet */ }
  }

  sidebarProvider.updateState({
    type: 'idle',
    repoName,
    apiConnected: connected,
    githubUser,
    history,
    trend,
  });
}

async function connectGitHub(): Promise<void> {
  const token = await getGitHubToken();
  if (!token) return;

  const client = getClient();
  try {
    const user = await client.getGitHubUser(token);
    vscode.window.showInformationMessage(`Connected to GitHub as @${user.login}`);
    refreshIdleState();
  } catch {
    vscode.window.showErrorMessage('Failed to connect to GitHub.');
  }
}

async function runSecurityAudit(): Promise<void> {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    vscode.window.showErrorMessage('Open a workspace folder first.');
    return;
  }

  const client = getClient();
  if (!(await client.healthCheck())) {
    vscode.window.showErrorMessage('API server offline. Run: npm run dev:api');
    return;
  }

  const repoPath = workspaceFolder.uri.fsPath;
  const repoName = workspaceFolder.name;

  try {
    const report = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'AiAutopsy: Security audit...', cancellable: false },
      () => client.startSecurityAudit(repoPath, repoName)
    );

    sidebarProvider.updateState({ type: 'security', report, repoName });

    const status = report.passed ? 'PASS' : 'FAIL';
    vscode.window.showInformationMessage(
      `Security audit ${status}: ${report.score}/100 — ${report.summary.critical} critical, ${report.summary.secrets} secrets`
    );
  } catch (err) {
    vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Security audit failed');
  }
}

async function runFullAudit(context: vscode.ExtensionContext): Promise<void> {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    vscode.window.showErrorMessage('Open a workspace folder first.');
    return;
  }

  const client = getClient();
  if (!(await client.healthCheck())) {
    sidebarProvider.updateState({
      type: 'error',
      message: 'API server offline. Start it with npm run dev:api',
      repoName: workspaceFolder.name,
    });
    return;
  }

  const repoPath = workspaceFolder.uri.fsPath;
  const repoName = workspaceFolder.name;

  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'AiAutopsy: Running audit...', cancellable: false },
      async () => {
        const { runId } = await client.startAudit(repoPath, repoName);
        lastRunId = runId;

        const report = await client.pollUntilComplete(runId, (run) => {
          sidebarProvider.updateState({ type: 'running', run, repoName });
        });

        lastReport = report;
        context.workspaceState.update('lastReport', report);
        context.workspaceState.update('lastRunId', runId);

        const token = await getGitHubTokenSilent();
        const history = await client.getHistory(repoName).catch(() => []);

        sidebarProvider.updateState({
          type: 'complete',
          report,
          runId,
          githubConnected: !!token,
          history,
        });

        vscode.window.showInformationMessage(
          `AiAutopsy: ${report.scores.overall}/100 — ${report.summary.totalIssues} issues (${report.summary.fixable} fixable)`
        );
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sidebarProvider.updateState({ type: 'error', message, repoName });
    vscode.window.showErrorMessage(`Audit failed: ${message}`);
  }
}

async function fixIssue(payload: { runId: string; issueId: string }): Promise<void> {
  const client = getClient();
  try {
    const patch = await client.previewFix(payload.runId, payload.issueId);
    const choice = await vscode.window.showInformationMessage(
      `Fix: ${patch.original.trim()} → ${patch.fixed.trim()}`,
      'Apply Fix',
      'Cancel'
    );
    if (choice === 'Apply Fix') {
      await client.applyFix(payload.runId, payload.issueId);
      vscode.window.showInformationMessage('Fix applied. Re-run audit to verify.');
    }
  } catch (err) {
    vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Fix failed');
  }
}

async function fixAllSafe(): Promise<void> {
  if (!lastRunId) {
    vscode.window.showWarningMessage('Run an audit first.');
    return;
  }

  const client = getClient();
  const choice = await vscode.window.showWarningMessage(
    'Apply all safe fixes? This creates a git branch and commits changes.',
    'Fix All Safe',
    'Cancel'
  );
  if (choice !== 'Fix All Safe') return;

  try {
    const result = await client.fixAllSafe(lastRunId);
    const msg = result.testsPassed
      ? `Applied ${result.applied.length} fixes. Tests passed.${result.branch ? ` Branch: ${result.branch}` : ''}`
      : `Applied ${result.applied.length} fixes. Some tests failed — review changes.`;
    vscode.window.showInformationMessage(msg);
  } catch (err) {
    vscode.window.showErrorMessage(err instanceof Error ? err.message : 'Batch fix failed');
  }
}

async function createPullRequest(): Promise<void> {
  if (!lastRunId) {
    vscode.window.showWarningMessage('Run an audit first.');
    return;
  }

  const token = await getGitHubToken();
  if (!token) return;

  const remote = parseGitHubRemote();
  if (!remote) {
    vscode.window.showErrorMessage('No GitHub remote found. Add origin pointing to GitHub.');
    return;
  }

  const client = getClient();
  try {
    await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'Creating PR...' },
      async () => {
        const result = await client.createPullRequest(
          token,
          remote.owner,
          remote.repo,
          lastRunId!
        );
        vscode.window.showInformationMessage(`PR created: ${result.fixesApplied} fixes applied`);
        vscode.env.openExternal(vscode.Uri.parse(result.prUrl));
      }
    );
  } catch (err) {
    vscode.window.showErrorMessage(err instanceof Error ? err.message : 'PR creation failed');
  }
}

function viewLastReport(): void {
  if (lastReport && lastRunId) {
    sidebarProvider.updateState({
      type: 'complete',
      report: lastReport,
      runId: lastRunId,
      githubConnected: false,
    });
  } else {
    vscode.window.showInformationMessage('No audit report yet.');
  }
}

async function exportReport(): Promise<void> {
  if (!lastReport) {
    vscode.window.showWarningMessage('No report to export.');
    return;
  }
  const doc = await vscode.workspace.openTextDocument({
    content: reportToMarkdown(lastReport),
    language: 'markdown',
  });
  await vscode.window.showTextDocument(doc);
}

function openIssueLocation(payload: { file: string; line: number }): void {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) return;
  const uri = vscode.Uri.file(path.join(workspaceFolder.uri.fsPath, payload.file));
  vscode.window.showTextDocument(uri, {
    selection: new vscode.Range(payload.line - 1, 0, payload.line - 1, 0),
  });
}

function getWorkspaceName(): string {
  return vscode.workspace.workspaceFolders?.[0]?.name ?? '';
}

export function deactivate(): void {}
