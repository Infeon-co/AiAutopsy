import fs from 'fs';
import path from 'path';
import type { GeneratedTest, TestGenerationResults } from '@ai-autopsy/shared';
import { getRepoFileTree, readFileSafe } from '../pipeline/run-audit';
import { detectStack } from '../scanners/stack-detector';

const EXPORTED_FN = /export\s+(?:async\s+)?function\s+(\w+)/g;
const EXPORTED_CONST = /export\s+(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\(/g;
const EXPORTED_ARROW = /export\s+(?:const|let)\s+(\w+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g;

function extractFunctions(content: string): string[] {
  const names: string[] = [];
  for (const re of [EXPORTED_FN, EXPORTED_CONST, EXPORTED_ARROW]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      if (!names.includes(m[1])) names.push(m[1]);
    }
  }
  return names;
}

function hasTestFile(repoPath: string, file: string, fnName: string): boolean {
  const base = path.basename(file, path.extname(file));
  const dir = path.dirname(file);
  const testPatterns = [
    `${base}.test.ts`, `${base}.spec.ts`, `${base}.test.js`, `${base}.spec.js`,
    `${fnName}.test.ts`, `${fnName}.spec.ts`,
  ];

  const allFiles = getRepoFileTree(repoPath);
  return testPatterns.some((p) =>
    allFiles.some((f) => f.endsWith(p) || f.includes(`__tests__/${fnName}`))
  );
}

function generateTestContent(
  fnName: string,
  sourceFile: string,
  framework: string | null
): string {
  const importPath = './' + path.basename(sourceFile, path.extname(sourceFile));
  const isVitest = framework === 'Vitest';

  return `import { describe, it, expect } from '${isVitest ? 'vitest' : '@jest/globals'}';
import { ${fnName} } from '${importPath}';

describe('${fnName}', () => {
  it('should be defined', () => {
    expect(${fnName}).toBeDefined();
  });

  it('should handle basic input', () => {
    // TODO: Add meaningful test cases based on function signature
    expect(typeof ${fnName}).toBe('function');
  });

  it('should handle edge cases', () => {
    // TODO: Test null, undefined, empty, boundary values
  });
});
`;
}

export function generateTests(repoPath: string, maxTests = 5): TestGenerationResults {
  const stack = detectStack(repoPath);
  const generated: GeneratedTest[] = [];
  const sourceFiles = getRepoFileTree(repoPath).filter(
    (f) => /\.(ts|js)$/.test(f) && !f.includes('.test.') && !f.includes('.spec.') && !f.includes('.d.ts')
  );

  for (const file of sourceFiles) {
    if (generated.length >= maxTests) break;

    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;

    const functions = extractFunctions(content);
    for (const fnName of functions) {
      if (generated.length >= maxTests) break;
      if (hasTestFile(repoPath, file, fnName)) continue;
      if (fnName.startsWith('_') || fnName === 'default') continue;

      const testFile = path.join(
        path.dirname(file),
        '__tests__',
        `${fnName}.test.ts`
      ).replace(/\\/g, '/');

      generated.push({
        file: testFile,
        targetFunction: fnName,
        targetFile: file,
        content: generateTestContent(fnName, file, stack.testFramework),
        applied: false,
      });
    }
  }

  return {
    generated,
    totalGenerated: generated.length,
    applied: 0,
  };
}

export function applyGeneratedTests(repoPath: string, tests: GeneratedTest[]): number {
  let applied = 0;
  for (const test of tests) {
    const fullPath = path.join(repoPath, test.file);
    const dir = path.dirname(fullPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(fullPath)) {
      fs.writeFileSync(fullPath, test.content, 'utf-8');
      test.applied = true;
      applied++;
    }
  }
  return applied;
}

export async function testGenerationStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  const results = generateTests(ctx.repoPath, 5);
  const applied = applyGeneratedTests(ctx.repoPath, results.generated);
  results.applied = applied;

  if (applied > 0) {
    ctx.issues.push({
      id: `gen-test-${Date.now()}`,
      severity: 'low',
      category: 'testing',
      title: `Generated ${applied} test file(s)`,
      description: `Auto-generated tests for uncovered functions: ${results.generated.filter(t => t.applied).map(t => t.targetFunction).join(', ')}`,
      location: { file: results.generated[0]?.file ?? 'tests/', line: 1 },
      suggestion: 'Review generated tests and add meaningful assertions.',
      fixable: false,
      ruleId: 'TEST-GEN',
    });
  }

  if (ctx.report) {
    ctx.report.testGeneration = results;
  }
}
