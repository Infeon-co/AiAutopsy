import * as vscode from 'vscode';
import * as path from 'path';
import { ApiClient, reportToMarkdown } from './api-client';
import { SidebarProvider } from './sidebar-provider';
import type { AuditReport } from '@ai-autopsy/shared';

let lastReport: AuditReport | undefined;
let sidebarProvider: SidebarProvider;

export function activate(context: vscode.ExtensionContext): void {
  sidebarProvider = new SidebarProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(SidebarProvider.viewType, sidebarProvider)
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('aiAutopsy.fullAudit', () => runFullAudit(context))
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('aiAutopsy.viewReport', () => {
      if (lastReport) {
        sidebarProvider.updateState({ type: 'complete', report: lastReport });
      } else {
        vscode.window.showInformationMessage('No audit report yet. Run a Full Codebase Audit first.');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('aiAutopsy.openIssue', (payload: { file: string; line: number }) => {
      openIssueLocation(payload.file, payload.line);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('aiAutopsy.exportReport', async () => {
      if (!lastReport) {
        vscode.window.showWarningMessage('No report to export.');
        return;
      }
      const md = reportToMarkdown(lastReport);
      const doc = await vscode.workspace.openTextDocument({
        content: md,
        language: 'markdown',
      });
      await vscode.window.showTextDocument(doc);
    })
  );

  checkApiAndUpdateIdle();
}

async function checkApiAndUpdateIdle(): Promise<void> {
  const config = vscode.workspace.getConfiguration('aiAutopsy');
  const apiUrl = config.get<string>('apiUrl') ?? 'http://127.0.0.1:3847';
  const client = new ApiClient(apiUrl);
  const connected = await client.healthCheck();
  const repoName = getWorkspaceName();
  sidebarProvider.updateState({ type: 'idle', repoName, apiConnected: connected });
}

async function runFullAudit(context: vscode.ExtensionContext): Promise<void> {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) {
    vscode.window.showErrorMessage('Open a workspace folder first.');
    return;
  }

  const config = vscode.workspace.getConfiguration('aiAutopsy');
  const apiUrl = config.get<string>('apiUrl') ?? 'http://127.0.0.1:3847';
  const client = new ApiClient(apiUrl);

  const connected = await client.healthCheck();
  if (!connected) {
    vscode.window.showErrorMessage(
      'AiAutopsy API is offline. Run: npm run dev:api'
    );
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
    vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'AiAutopsy: Running audit...', cancellable: false },
      async () => {
        const { runId } = await client.startAudit(repoPath, repoName);

        const report = await client.pollUntilComplete(runId, (run) => {
          sidebarProvider.updateState({ type: 'running', run, repoName });
        });

        lastReport = report;
        sidebarProvider.updateState({ type: 'complete', report });
        context.workspaceState.update('lastReport', report);

        const { summary, scores } = report;
        vscode.window.showInformationMessage(
          `AiAutopsy complete: ${scores.overall}/100 — ${summary.totalIssues} issues (${summary.critical} critical)`
        );
      }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    sidebarProvider.updateState({ type: 'error', message, repoName });
    vscode.window.showErrorMessage(`Audit failed: ${message}`);
  }
}

function openIssueLocation(file: string, line: number): void {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) return;

  const uri = vscode.Uri.file(path.join(workspaceFolder.uri.fsPath, file));
  vscode.window.showTextDocument(uri, {
    selection: new vscode.Range(line - 1, 0, line - 1, 0),
  });
}

function getWorkspaceName(): string {
  return vscode.workspace.workspaceFolders?.[0]?.name ?? '';
}

export function deactivate(): void {}
