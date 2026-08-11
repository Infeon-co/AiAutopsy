import fs from 'fs';
import path from 'path';
import type { ProjectStructure, StackInfo } from '@ai-autopsy/shared';
import { findFiles, getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const FRONTEND_DIRS = ['src/components', 'src/pages', 'components', 'pages', 'app', 'src/app', 'public'];
const BACKEND_DIRS = ['src/controllers', 'src/routes', 'src/services', 'controllers', 'routes', 'api', 'src/api', 'server'];
const TEST_DIRS = ['test', 'tests', '__tests__', 'spec', 'src/__tests__'];
const CONFIG_FILES = ['package.json', 'tsconfig.json', 'vite.config.ts', 'webpack.config.js', '.env.example'];

export function detectStack(repoPath: string): StackInfo {
  const detectedFrom: string[] = [];
  const languages: string[] = [];
  const frameworks: string[] = [];
  let packageManager: string | null = null;
  let testFramework: string | null = null;
  let database: string | null = null;
  let buildTool: string | null = null;

  if (fs.existsSync(path.join(repoPath, 'package.json'))) {
    detectedFrom.push('package.json');
    const pkg = JSON.parse(readFileSafe(path.join(repoPath, 'package.json')) ?? '{}');
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };

    if (deps.typescript || fs.existsSync(path.join(repoPath, 'tsconfig.json'))) {
      languages.push('TypeScript');
      detectedFrom.push('tsconfig.json');
    } else {
      languages.push('JavaScript');
    }

    if (deps.react || deps['react-dom']) frameworks.push('React');
    if (deps.vue) frameworks.push('Vue');
    if (deps.express) frameworks.push('Express');
    if (deps.fastify) frameworks.push('Fastify');
    if (deps.next) frameworks.push('Next.js');
    if (deps.nuxt) frameworks.push('Nuxt');
    if (deps['@nestjs/core']) frameworks.push('NestJS');

    if (deps.vitest) testFramework = 'Vitest';
    else if (deps.jest) testFramework = 'Jest';
    else if (deps.mocha) testFramework = 'Mocha';

    if (deps.vite) buildTool = 'Vite';
    else if (deps.webpack) buildTool = 'Webpack';
    else if (deps['@nestjs/core']) buildTool = 'Nest CLI';

    if (deps.pg || deps.postgres) database = 'PostgreSQL';
    else if (deps.mysql || deps.mysql2) database = 'MySQL';
    else if (deps.mongodb || deps.mongoose) database = 'MongoDB';
    else if (deps.sqlite3 || deps['better-sqlite3']) database = 'SQLite';
  }

  if (fs.existsSync(path.join(repoPath, 'requirements.txt')) || fs.existsSync(path.join(repoPath, 'pyproject.toml'))) {
    detectedFrom.push('requirements.txt/pyproject.toml');
    languages.push('Python');
    if (fs.existsSync(path.join(repoPath, 'pyproject.toml'))) {
      const content = readFileSafe(path.join(repoPath, 'pyproject.toml')) ?? '';
      if (content.includes('django')) frameworks.push('Django');
      if (content.includes('fastapi')) frameworks.push('FastAPI');
      if (content.includes('flask')) frameworks.push('Flask');
      if (content.includes('pytest')) testFramework = 'pytest';
    }
  }

  if (fs.existsSync(path.join(repoPath, 'go.mod'))) {
    detectedFrom.push('go.mod');
    languages.push('Go');
  }

  if (fs.existsSync(path.join(repoPath, 'Cargo.toml'))) {
    detectedFrom.push('Cargo.toml');
    languages.push('Rust');
  }

  if (fs.existsSync(path.join(repoPath, 'pom.xml'))) {
    detectedFrom.push('pom.xml');
    languages.push('Java');
    frameworks.push('Maven');
  }

  if (fs.existsSync(path.join(repoPath, 'pnpm-lock.yaml'))) packageManager = 'pnpm';
  else if (fs.existsSync(path.join(repoPath, 'yarn.lock'))) packageManager = 'yarn';
  else if (fs.existsSync(path.join(repoPath, 'package-lock.json'))) packageManager = 'npm';
  else if (fs.existsSync(path.join(repoPath, 'bun.lockb'))) packageManager = 'bun';

  if (languages.length === 0) languages.push('Unknown');

  const parts = [
    ...languages,
    ...frameworks,
    buildTool,
    testFramework,
    database,
  ].filter(Boolean);

  return {
    languages,
    frameworks,
    packageManager,
    testFramework,
    database,
    buildTool,
    detectedFrom: [...new Set(detectedFrom)],
    summary: parts.join(' + ') || 'Unknown stack',
  };
}

export function mapProjectStructure(repoPath: string): ProjectStructure {
  const files = getRepoFileTree(repoPath);
  const structure: ProjectStructure = {
    frontend: [],
    backend: [],
    database: [],
    tests: [],
    config: [],
    other: [],
  };

  for (const file of files) {
    const lower = file.toLowerCase();
    if (TEST_DIRS.some((d) => lower.includes(d)) || /\.(test|spec)\.(ts|js|tsx|jsx|py)$/.test(lower)) {
      structure.tests.push(file);
    } else if (FRONTEND_DIRS.some((d) => lower.startsWith(d))) {
      structure.frontend.push(file);
    } else if (BACKEND_DIRS.some((d) => lower.startsWith(d))) {
      structure.backend.push(file);
    } else if (/\.(sql|prisma|migration)/.test(lower) || lower.includes('database') || lower.includes('db/')) {
      structure.database.push(file);
    } else if (CONFIG_FILES.some((c) => lower.endsWith(c)) || lower.includes('config')) {
      structure.config.push(file);
    } else {
      structure.other.push(file);
    }
  }

  return structure;
}

export function understandingStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.structure = mapProjectStructure(ctx.repoPath);
  return Promise.resolve();
}

export function stackDetectionStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.stack = detectStack(ctx.repoPath);
  return Promise.resolve();
}
