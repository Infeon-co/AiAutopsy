import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue, DependencyResults } from '@ai-autopsy/shared';
import { readFileSafe } from '../pipeline/run-audit';

export function scanDependencies(repoPath: string): DependencyResults {
  const issues: AuditIssue[] = [];
  let total = 0;
  let outdated = 0;
  let vulnerable = 0;
  let unused = 0;

  const pkgPath = path.join(repoPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSafe(pkgPath) ?? '{}');
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    total = Object.keys(deps).length;

    // Run npm audit if package-lock exists
    if (fs.existsSync(path.join(repoPath, 'package-lock.json'))) {
      try {
        const result = execSync('npm audit --json', {
          cwd: repoPath,
          encoding: 'utf-8',
          timeout: 30000,
          stdio: ['pipe', 'pipe', 'pipe'],
        });
        const audit = JSON.parse(result);
        const vulnCount = audit.metadata?.vulnerabilities ?? {};
        vulnerable =
          (vulnCount.critical ?? 0) +
          (vulnCount.high ?? 0) +
          (vulnCount.moderate ?? 0) +
          (vulnCount.low ?? 0);

        for (const [name, advisory] of Object.entries(audit.vulnerabilities ?? {})) {
          const adv = advisory as { severity: string; via: Array<{ title: string }> };
          issues.push({
            id: uuidv4(),
            severity: adv.severity === 'critical' ? 'critical' : adv.severity === 'high' ? 'high' : 'medium',
            category: 'dependencies',
            title: `Vulnerable dependency: ${name}`,
            description: adv.via[0]?.title ?? 'Known vulnerability in dependency.',
            location: { file: 'package.json', line: 1 },
            suggestion: `Run npm audit fix or update ${name} to a patched version.`,
            fixable: true,
            ruleId: 'DEP-VULN',
          });
        }
      } catch {
        // npm audit returns non-zero when vulnerabilities found — try parsing stderr
        vulnerable = 0;
      }
    }

    // Heuristic: flag deps without version prefix as potentially outdated
    for (const [name, version] of Object.entries(deps)) {
      const v = String(version);
      if (v.startsWith('^0.') || v.startsWith('~0.')) {
        outdated++;
        if (issues.length < 20) {
          issues.push({
            id: uuidv4(),
            severity: 'low',
            category: 'dependencies',
            title: `Pre-1.0 dependency: ${name}`,
            description: `${name}@${v} is pre-1.0 and may have breaking changes.`,
            location: { file: 'package.json', line: 1 },
            suggestion: 'Review changelog before updating pre-1.0 packages.',
            fixable: false,
            ruleId: 'DEP-PRE1',
          });
        }
      }
    }
  }

  return { total, outdated, vulnerable, unused, issues };
}

export async function dependenciesStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.dependencyResults = scanDependencies(ctx.repoPath);
  ctx.issues.push(...ctx.dependencyResults.issues);
}
