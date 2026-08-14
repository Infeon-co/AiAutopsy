import fs from 'fs';
import path from 'path';
import type { AuditIssue, SecurityAuditReport, SecurityCheck } from '@ai-autopsy/shared';
import { scanSecurity } from '../scanners/security-scanner';
import { scanDependencies } from '../scanners/dependency-scanner';
import { findFiles, readFileSafe } from '../pipeline/run-audit';

function countBySeverity(issues: AuditIssue[], severity: string): number {
  return issues.filter((i) => i.severity === severity).length;
}

function runConfigChecks(repoPath: string): SecurityCheck[] {
  const checks: SecurityCheck[] = [];

  const gitignore = readFileSafe(path.join(repoPath, '.gitignore'));
  checks.push({
    id: 'cfg-gitignore-env',
    name: '.env in .gitignore',
    status: gitignore?.includes('.env') ? 'pass' : 'fail',
    description: gitignore?.includes('.env')
      ? '.env files are ignored by git'
      : 'Add .env to .gitignore to prevent secret leaks',
  });

  const hasEnvCommitted = findFiles(repoPath, /^\.env(?!\.example)/).length > 0;
  checks.push({
    id: 'cfg-no-env-committed',
    name: 'No .env files committed',
    status: hasEnvCommitted ? 'fail' : 'pass',
    description: hasEnvCommitted
      ? '.env file found in repository — rotate secrets immediately'
      : 'No committed .env files detected',
  });

  const pkgPath = path.join(repoPath, 'package.json');
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSafe(pkgPath) ?? '{}');
    checks.push({
      id: 'cfg-no-postinstall-script',
      name: 'Safe npm scripts',
      status: pkg.scripts?.postinstall?.includes('curl') || pkg.scripts?.preinstall?.includes('curl')
        ? 'warn'
        : 'pass',
      description: 'No suspicious remote scripts in install hooks',
    });
  }

  const hasLockfile =
    fs.existsSync(path.join(repoPath, 'package-lock.json')) ||
    fs.existsSync(path.join(repoPath, 'pnpm-lock.yaml')) ||
    fs.existsSync(path.join(repoPath, 'yarn.lock'));
  if (fs.existsSync(pkgPath)) {
    checks.push({
      id: 'cfg-lockfile',
      name: 'Dependency lockfile present',
      status: hasLockfile ? 'pass' : 'warn',
      description: hasLockfile
        ? 'Lockfile ensures reproducible dependency installs'
        : 'No lockfile — dependency versions may drift and hide supply-chain risk',
    });
  }

  return checks;
}

export function buildSecurityReport(
  runId: string,
  repoPath: string,
  repoName: string,
  startedAt: number
): SecurityAuditReport {
  const codeIssues = scanSecurity(repoPath);
  const depResults = scanDependencies(repoPath);
  const depIssues = depResults.issues.filter((i) => i.category === 'dependencies');
  const configChecks = runConfigChecks(repoPath);

  const allIssues = [...codeIssues, ...depIssues];
  const secrets = codeIssues.filter((i) => i.ruleId === 'SEC-SECRET' || i.ruleId === 'SEC-ENV').length;
  const failedChecks = configChecks.filter((c) => c.status === 'fail').length;

  let score = 100;
  score -= countBySeverity(allIssues, 'critical') * 15;
  score -= countBySeverity(allIssues, 'high') * 8;
  score -= countBySeverity(allIssues, 'medium') * 4;
  score -= countBySeverity(allIssues, 'low') * 2;
  score -= failedChecks * 10;
  score = Math.max(0, Math.min(100, score));

  const critical = countBySeverity(allIssues, 'critical');
  const high = countBySeverity(allIssues, 'high');

  return {
    runId,
    repoName,
    completedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    score,
    passed: critical === 0 && secrets === 0 && failedChecks === 0,
    issues: allIssues.sort((a, b) => {
      const order = { critical: 0, high: 1, medium: 2, low: 3 };
      return order[a.severity] - order[b.severity];
    }),
    checks: configChecks,
    summary: {
      total: allIssues.length,
      critical,
      high,
      medium: countBySeverity(allIssues, 'medium'),
      low: countBySeverity(allIssues, 'low'),
      secrets,
      vulnerabilities: codeIssues.filter((i) => i.ruleId?.startsWith('SEC') && i.ruleId !== 'SEC-SECRET').length,
      dependencyVulns: depResults.vulnerable,
      fixable: allIssues.filter((i) => i.fixable).length,
      failedChecks,
    },
  };
}

export async function runSecurityAudit(
  runId: string,
  repoPath: string,
  repoName: string
): Promise<SecurityAuditReport> {
  const startedAt = Date.now();
  return buildSecurityReport(runId, repoPath, repoName, startedAt);
}

export function securityIssuesToMarkdown(report: SecurityAuditReport): string {
  let md = `# 🔐 Security Audit — ${report.repoName}\n\n`;
  md += `**Score:** ${report.score}/100 | **Status:** ${report.passed ? '✅ PASS' : '❌ FAIL'}\n\n`;

  md += `## Summary\n\n`;
  md += `| Check | Count |\n|-------|-------|\n`;
  md += `| Critical | ${report.summary.critical} |\n`;
  md += `| High | ${report.summary.high} |\n`;
  md += `| Secrets exposed | ${report.summary.secrets} |\n`;
  md += `| Dependency CVEs | ${report.summary.dependencyVulns} |\n`;
  md += `| Failed config checks | ${report.summary.failedChecks} |\n\n`;

  md += `## Configuration Checks\n\n`;
  for (const check of report.checks) {
    const icon = check.status === 'pass' ? '✅' : check.status === 'fail' ? '❌' : '⚠️';
    md += `- ${icon} **${check.name}** — ${check.description}\n`;
  }

  md += `\n## Security Issues\n\n`;
  for (const issue of report.issues) {
    md += `### ${issue.severity.toUpperCase()} — ${issue.title}\n`;
    md += `\`${issue.location.file}:${issue.location.line}\`\n\n`;
    md += `${issue.description}\n\n`;
    if (issue.suggestion) md += `> ${issue.suggestion}\n\n`;
  }

  return md;
}
