import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue } from '@ai-autopsy/shared';
import { getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const BUG_PATTERNS: Array<{
  pattern: RegExp;
  title: string;
  description: string;
  suggestion: string;
  severity: 'high' | 'medium' | 'low';
  ruleId: string;
}> = [
  {
    pattern: /catch\s*\(\s*\)\s*\{\s*\}/,
    title: 'Empty catch block',
    description: 'Exceptions are swallowed silently, hiding potential bugs.',
    suggestion: 'Log the error or re-throw with context.',
    severity: 'medium',
    ruleId: 'BUG001',
  },
  {
    pattern: /\.then\([^)]*\)(?![\s\S]*\.catch)/,
    title: 'Unhandled promise — missing .catch()',
    description: 'Promise chain may reject without error handling.',
    suggestion: 'Add .catch() handler or use async/await with try/catch.',
    severity: 'high',
    ruleId: 'BUG002',
  },
  {
    pattern: /==(?!=)/,
    title: 'Loose equality (==)',
    description: 'Loose equality can cause unexpected type coercion bugs.',
    suggestion: 'Use strict equality (===) instead.',
    severity: 'low',
    ruleId: 'BUG003',
  },
  {
    pattern: /while\s*\(\s*true\s*\)/,
    title: 'Potential infinite loop',
    description: 'while(true) without guaranteed break can hang the process.',
    suggestion: 'Add explicit break conditions or use event-driven patterns.',
    severity: 'high',
    ruleId: 'BUG004',
  },
  {
    pattern: /console\.(log|debug|info)\(/,
    title: 'Debug console statement',
    description: 'Console statements left in production code.',
    suggestion: 'Remove debug logs or use a proper logging library.',
    severity: 'low',
    ruleId: 'BUG005',
  },
];

export function scanBugs(repoPath: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const files = getRepoFileTree(repoPath).filter((f) =>
    /\.(ts|tsx|js|jsx)$/.test(f) && !f.includes('.test.') && !f.includes('.spec.')
  );

  for (const file of files) {
    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      for (const rule of BUG_PATTERNS) {
        rule.pattern.lastIndex = 0;
        if (rule.pattern.test(lines[i])) {
          issues.push({
            id: uuidv4(),
            severity: rule.severity,
            category: 'bugs',
            title: rule.title,
            description: rule.description,
            location: { file, line: i + 1 },
            suggestion: rule.suggestion,
            fixable: rule.ruleId === 'BUG003' || rule.ruleId === 'BUG005',
            ruleId: rule.ruleId,
          });
        }
      }
    }
  }

  return issues.slice(0, 30);
}

export async function bugsStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.issues.push(...scanBugs(ctx.repoPath));
}
