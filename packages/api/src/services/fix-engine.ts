import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import type { AuditIssue, BatchFixResult, FixPatch, FixResult } from '@ai-autopsy/shared';
import { SAFE_FIX_RULES } from '@ai-autopsy/shared';
import { readFileSafe } from '../pipeline/run-audit';
import { runTests } from '../scanners/test-runner';

function isSafeFix(issue: AuditIssue): boolean {
  return issue.fixable && !!issue.ruleId && (SAFE_FIX_RULES as readonly string[]).includes(issue.ruleId);
}

function applyLineFix(content: string, line: number, ruleId: string): { fixed: string; changed: boolean } {
  const lines = content.split('\n');
  const idx = line - 1;
  if (idx < 0 || idx >= lines.length) return { fixed: content, changed: false };

  let newLine = lines[idx];
  const original = newLine;

  switch (ruleId) {
    case 'BUG003':
      newLine = newLine.replace(/([^=!])==([^=])/g, '$1===$2');
      break;
    case 'BUG005':
      if (/console\.(log|debug|info)\(/.test(newLine)) {
        newLine = '';
      }
      break;
    case 'PERF003':
      newLine = newLine.replace(/JSON\.parse\(JSON\.stringify\(([^)]+)\)\)/g, 'structuredClone($1)');
      break;
    case 'SEC-ENV':
      return { fixed: content, changed: false };
    default:
      return { fixed: content, changed: false };
  }

  if (newLine !== original) {
    if (newLine === '') {
      lines.splice(idx, 1);
    } else {
      lines[idx] = newLine;
    }
    return { fixed: lines.join('\n'), changed: true };
  }
  return { fixed: content, changed: false };
}

export function generateFix(repoPath: string, issue: AuditIssue): FixResult {
  if (!issue.fixable) {
    return { success: false, issueId: issue.id, error: 'Issue is not auto-fixable' };
  }

  const filePath = path.join(repoPath, issue.location.file);
  const content = readFileSafe(filePath);
  if (!content) {
    return { success: false, issueId: issue.id, error: 'File not found' };
  }

  const { fixed, changed } = applyLineFix(content, issue.location.line, issue.ruleId ?? '');
  if (!changed) {
    return { success: false, issueId: issue.id, error: 'No automatic fix available for this line' };
  }

  const originalLine = content.split('\n')[issue.location.line - 1] ?? '';
  const fixedLine = fixed.split('\n')[issue.location.line - 1] ?? '(removed)';

  return {
    success: true,
    issueId: issue.id,
    patch: {
      issueId: issue.id,
      file: issue.location.file,
      original: originalLine,
      fixed: fixedLine,
      line: issue.location.line,
    },
  };
}

export function applyFix(repoPath: string, patch: FixPatch): void {
  const filePath = path.join(repoPath, patch.file);
  const content = readFileSafe(filePath);
  if (!content) throw new Error(`File not found: ${patch.file}`);

  const lines = content.split('\n');
  const idx = patch.line - 1;

  if (patch.fixed === '(removed)') {
    lines.splice(idx, 1);
  } else {
    lines[idx] = patch.fixed;
  }

  fs.writeFileSync(filePath, lines.join('\n'), 'utf-8');
}

export async function fixAllSafe(
  repoPath: string,
  issues: AuditIssue[],
  createBranch = true
): Promise<BatchFixResult> {
  const safeIssues = issues.filter(isSafeFix);
  const applied: FixResult[] = [];
  const skipped: string[] = [];

  let branch: string | undefined;
  if (createBranch) {
    branch = `ai-audit/fix-${new Date().toISOString().slice(0, 10)}`;
    try {
      execSync('git rev-parse --git-dir', { cwd: repoPath, stdio: 'pipe' });
      execSync(`git checkout -b ${branch}`, { cwd: repoPath, stdio: 'pipe' });
    } catch {
      branch = undefined;
    }
  }

  for (const issue of safeIssues) {
    const result = generateFix(repoPath, issue);
    if (result.success && result.patch) {
      try {
        applyFix(repoPath, result.patch);
        applied.push(result);
      } catch {
        skipped.push(issue.id);
      }
    } else {
      skipped.push(issue.id);
    }
  }

  let testsPassed: boolean | undefined;
  let testOutput: string | undefined;

  if (applied.length > 0) {
    const testResults = await runTests(repoPath);
    testsPassed = testResults.failed === 0;
    testOutput = testResults.output;

    if (branch && testsPassed) {
      try {
        execSync('git add -A', { cwd: repoPath, stdio: 'pipe' });
        execSync(`git commit -m "fix: apply ${applied.length} safe audit fixes"`, {
          cwd: repoPath,
          stdio: 'pipe',
        });
      } catch {
        // commit may fail if nothing staged
      }
    }
  }

  return { applied, skipped, branch, testsPassed, testOutput };
}

export function previewFix(repoPath: string, issue: AuditIssue): FixPatch | null {
  const result = generateFix(repoPath, issue);
  return result.patch ?? null;
}
