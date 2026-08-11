import * as vscode from 'vscode';
import { execSync } from 'child_process';

const GITHUB_SCOPES = ['read:user', 'repo'];

export async function getGitHubToken(): Promise<string | undefined> {
  const session = await vscode.authentication.getSession('github', GITHUB_SCOPES, {
    createIfNone: true,
  });
  return session?.accessToken;
}

export async function getGitHubTokenSilent(): Promise<string | undefined> {
  const session = await vscode.authentication.getSession('github', GITHUB_SCOPES, {
    createIfNone: false,
  });
  return session?.accessToken;
}

export function parseGitHubRemote(): { owner: string; repo: string } | null {
  const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
  if (!workspaceFolder) return null;

  try {
    const remote = execSync('git remote get-url origin', {
      cwd: workspaceFolder.uri.fsPath,
      encoding: 'utf-8',
    }).trim();

    const match = remote.match(/github\.com[:/]([^/]+)\/(.+?)(?:\.git)?$/);
    if (!match) return null;
    return { owner: match[1], repo: match[2] };
  } catch {
    return null;
  }
}
