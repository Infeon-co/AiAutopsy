import type { AuditIssue, AuditReport, HealthScores } from '@ai-autopsy/shared';
import type { PipelineContext } from '../pipeline/types';

function countByCategory(issues: AuditIssue[], category: string): number {
  return issues.filter((i) => i.category === category).length;
}

function countBySeverity(issues: AuditIssue[], severity: string): number {
  return issues.filter((i) => i.severity === severity).length;
}

function scoreFromIssues(issueCount: number, weight: number): number {
  const penalty = Math.min(issueCount * weight, 60);
  return Math.max(40, Math.round(100 - penalty));
}

export function calculateHealthScores(ctx: PipelineContext): HealthScores {
  const { issues, testResults, dependencyResults } = ctx;

  const securityIssues = countByCategory(issues, 'security');
  const criticalSecurity = issues.filter((i) => i.category === 'security' && i.severity === 'critical').length;

  const security = Math.max(0, 100 - securityIssues * 8 - criticalSecurity * 15);

  let testing = 50;
  if (testResults?.ran) {
    const passRate = testResults.total > 0 ? testResults.passed / testResults.total : 0;
    testing = Math.round(40 + passRate * 60);
  } else if (testResults?.framework) {
    testing = 30;
  }

  const architecture = scoreFromIssues(countByCategory(issues, 'architecture'), 6);
  const performance = scoreFromIssues(countByCategory(issues, 'performance'), 5);
  const codeQuality = scoreFromIssues(countByCategory(issues, 'code-quality'), 3);

  let dependencies = 90;
  if (dependencyResults) {
    dependencies = Math.max(0, 100 - dependencyResults.vulnerable * 10 - dependencyResults.outdated * 2);
  }

  const overall = Math.round(
    security * 0.25 +
    testing * 0.2 +
    architecture * 0.15 +
    performance * 0.1 +
    codeQuality * 0.15 +
    dependencies * 0.15
  );

  return {
    overall,
    security: Math.round(security),
    testing: Math.round(testing),
    architecture: Math.round(architecture),
    performance: Math.round(performance),
    codeQuality: Math.round(codeQuality),
    dependencies: Math.round(dependencies),
  };
}

export function buildReport(ctx: PipelineContext): AuditReport {
  const scores = calculateHealthScores(ctx);
  const completedAt = new Date().toISOString();

  return {
    runId: ctx.runId,
    repoName: ctx.repoName,
    completedAt,
    durationMs: Date.now() - ctx.startedAt,
    stack: ctx.stack ?? {
      languages: ['Unknown'],
      frameworks: [],
      packageManager: null,
      testFramework: null,
      database: null,
      buildTool: null,
      detectedFrom: [],
      summary: 'Unknown stack',
    },
    structure: ctx.structure ?? {
      frontend: [],
      backend: [],
      database: [],
      tests: [],
      config: [],
      other: [],
    },
    scores,
    issues: ctx.issues,
    testResults: ctx.testResults ?? {
      framework: null,
      total: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      coverage: null,
      durationMs: 0,
      output: 'No tests run.',
      ran: false,
    },
    dependencyResults: ctx.dependencyResults ?? {
      total: 0,
      outdated: 0,
      vulnerable: 0,
      unused: 0,
      issues: [],
    },
    testGeneration: ctx.testGeneration ?? undefined,
    summary: {
      totalIssues: ctx.issues.length,
      critical: countBySeverity(ctx.issues, 'critical'),
      high: countBySeverity(ctx.issues, 'high'),
      medium: countBySeverity(ctx.issues, 'medium'),
      low: countBySeverity(ctx.issues, 'low'),
      fixable: ctx.issues.filter((i) => i.fixable).length,
    },
  };
}

export async function scoringStage(ctx: PipelineContext): Promise<void> {
  ctx.scores = calculateHealthScores(ctx);
  ctx.report = buildReport(ctx);
}
