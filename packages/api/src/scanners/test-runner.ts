import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import type { TestResults } from '@ai-autopsy/shared';
import { detectStack } from './stack-detector';

export async function runTests(repoPath: string): Promise<TestResults> {
  const stack = detectStack(repoPath);
  const start = Date.now();
  const defaultResult: TestResults = {
    framework: stack.testFramework,
    total: 0,
    passed: 0,
    failed: 0,
    skipped: 0,
    coverage: null,
    durationMs: 0,
    output: '',
    ran: false,
  };

  const pkgPath = path.join(repoPath, 'package.json');
  if (!fs.existsSync(pkgPath)) return defaultResult;

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  if (!pkg.scripts?.test || pkg.scripts.test.includes('no test')) {
    defaultResult.output = 'No test script configured.';
    return defaultResult;
  }

  try {
    const output = execSync('npm test -- --passWithNoTests --watchAll=false 2>&1', {
      cwd: repoPath,
      encoding: 'utf-8',
      timeout: 60000,
      env: { ...process.env, CI: 'true' },
    });

    const passed = (output.match(/(\d+) passed/) ?? [])[1];
    const failed = (output.match(/(\d+) failed/) ?? [])[1];
    const total = (output.match(/Tests:\s*(\d+)/) ?? output.match(/(\d+) total/) ?? [])[1];

    return {
      framework: stack.testFramework,
      total: Number(total ?? passed ?? 0) + Number(failed ?? 0),
      passed: Number(passed ?? 0),
      failed: Number(failed ?? 0),
      skipped: 0,
      coverage: null,
      durationMs: Date.now() - start,
      output: output.slice(-2000),
      ran: true,
    };
  } catch (err) {
    const output = err instanceof Error && 'stdout' in err ? String((err as { stdout: Buffer }).stdout) : String(err);
    const failed = (output.match(/(\d+) failed/) ?? [])[1];

    return {
      framework: stack.testFramework,
      total: Number(failed ?? 1),
      passed: 0,
      failed: Number(failed ?? 1),
      skipped: 0,
      coverage: null,
      durationMs: Date.now() - start,
      output: output.slice(-2000),
      ran: true,
    };
  }
}

export async function testingStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.testResults = await runTests(ctx.repoPath);
}
