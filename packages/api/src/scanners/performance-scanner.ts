import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue } from '@ai-autopsy/shared';
import { getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const PERF_PATTERNS: Array<{
  pattern: RegExp;
  title: string;
  description: string;
  suggestion: string;
  severity: 'high' | 'medium' | 'low';
  ruleId: string;
}> = [
  {
    pattern: /for\s*\([^)]*\)\s*\{[^}]*await/,
    title: 'Await inside loop (sequential async)',
    description: 'Awaiting inside a loop runs operations sequentially instead of in parallel.',
    suggestion: 'Use Promise.all() to run async operations in parallel.',
    severity: 'high',
    ruleId: 'PERF001',
  },
  {
    pattern: /\.find\([^)]+\)[\s\S]*\.find\(/,
    title: 'Nested .find() calls — O(n²)',
    description: 'Nested array searches can be slow on large datasets.',
    suggestion: 'Use a Map or Set for O(1) lookups.',
    severity: 'medium',
    ruleId: 'PERF002',
  },
  {
    pattern: /JSON\.parse\(JSON\.stringify\(/,
    title: 'Deep clone via JSON serialization',
    description: 'JSON clone is slow and loses Date, Map, undefined values.',
    suggestion: 'Use structuredClone() or a dedicated clone utility.',
    severity: 'low',
    ruleId: 'PERF003',
  },
  {
    pattern: /useEffect\(\s*\(\)\s*=>\s*\{[^}]*fetch/,
    title: 'Fetch in useEffect without cleanup',
    description: 'Uncancelled fetch in useEffect can cause memory leaks and race conditions.',
    suggestion: 'Use AbortController and cleanup function in useEffect return.',
    severity: 'medium',
    ruleId: 'PERF004',
  },
  {
    pattern: /SELECT[\s\S]*FROM[\s\S]*WHERE[\s\S]*SELECT/i,
    title: 'Potential N+1 query pattern',
    description: 'Nested SELECT queries may indicate N+1 database access.',
    suggestion: 'Use JOINs or batch queries with IN clause.',
    severity: 'high',
    ruleId: 'PERF005',
  },
];

export function scanPerformance(repoPath: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const files = getRepoFileTree(repoPath).filter((f) => /\.(ts|tsx|js|jsx|py|sql)$/.test(f));

  for (const file of files) {
    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;
    const lines = content.split('\n');

    for (let i = 0; i < lines.length; i++) {
      for (const rule of PERF_PATTERNS) {
        rule.pattern.lastIndex = 0;
        if (rule.pattern.test(lines[i])) {
          issues.push({
            id: uuidv4(),
            severity: rule.severity,
            category: 'performance',
            title: rule.title,
            description: rule.description,
            location: { file, line: i + 1 },
            suggestion: rule.suggestion,
            fixable: rule.ruleId === 'PERF003',
            ruleId: rule.ruleId,
          });
        }
      }
    }
  }

  return issues.slice(0, 20);
}

export async function performanceStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.issues.push(...scanPerformance(ctx.repoPath));
}
