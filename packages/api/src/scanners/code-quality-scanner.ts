import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue } from '@ai-autopsy/shared';
import { getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const MAX_FUNCTION_LINES = 80;
const MAX_FILE_LINES = 500;

export function scanCodeQuality(repoPath: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const files = getRepoFileTree(repoPath).filter((f) => /\.(ts|tsx|js|jsx|py)$/.test(f));

  for (const file of files) {
    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;
    const lines = content.split('\n');

    if (lines.length > MAX_FILE_LINES) {
      issues.push({
        id: uuidv4(),
        severity: 'medium',
        category: 'code-quality',
        title: 'Large file detected',
        description: `${file} has ${lines.length} lines, exceeding the ${MAX_FILE_LINES} line threshold.`,
        location: { file, line: 1 },
        suggestion: 'Split into smaller, focused modules.',
        fixable: false,
        ruleId: 'QUAL001',
      });
    }

    // Detect long functions
    let funcStart = -1;
    let braceDepth = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/function\s+\w+|(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\(/.test(line) && funcStart === -1) {
        funcStart = i;
        braceDepth = 0;
      }
      if (funcStart >= 0) {
        braceDepth += (line.match(/\{/g) ?? []).length;
        braceDepth -= (line.match(/\}/g) ?? []).length;
        if (braceDepth <= 0 && i > funcStart) {
          const funcLen = i - funcStart + 1;
          if (funcLen > MAX_FUNCTION_LINES) {
            issues.push({
              id: uuidv4(),
              severity: 'medium',
              category: 'code-quality',
              title: 'Large function detected',
              description: `Function starting at line ${funcStart + 1} spans ${funcLen} lines.`,
              location: { file, line: funcStart + 1 },
              suggestion: 'Break into smaller functions with single responsibilities.',
              fixable: false,
              ruleId: 'QUAL002',
            });
          }
          funcStart = -1;
        }
      }
    }

    // TODO/FIXME comments
    lines.forEach((line, i) => {
      if (/TODO|FIXME|HACK|XXX/.test(line)) {
        issues.push({
          id: uuidv4(),
          severity: 'low',
          category: 'code-quality',
          title: 'Unresolved TODO/FIXME',
          description: line.trim().slice(0, 100),
          location: { file, line: i + 1 },
          suggestion: 'Resolve or create a ticket for this item.',
          fixable: false,
          ruleId: 'QUAL003',
        });
      }
    });
  }

  return issues.slice(0, 25);
}

export async function codeQualityStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.issues.push(...scanCodeQuality(ctx.repoPath));
}
