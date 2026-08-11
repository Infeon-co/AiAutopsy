import type { AuditStage } from '@ai-autopsy/shared';
import { registerPipelineStages } from './run-audit';
import { understandingStage, stackDetectionStage } from '../scanners/stack-detector';
import { testingStage } from '../scanners/test-runner';
import { testGenerationStage } from '../scanners/test-generator';
import { securityStage } from '../scanners/security-scanner';
import { dependenciesStage } from '../scanners/dependency-scanner';
import { architectureStage } from '../scanners/architecture-scanner';
import { bugsStage } from '../scanners/bug-scanner';
import { codeQualityStage } from '../scanners/code-quality-scanner';
import { performanceStage } from '../scanners/performance-scanner';
import { scoringStage } from '../scanners/health-scorer';

const STAGE_NAMES: AuditStage[] = [
  'understanding',
  'stack-detection',
  'testing',
  'test-generation',
  'security',
  'dependencies',
  'architecture',
  'code-quality',
  'performance',
  'scoring',
];

const STAGE_HANDLERS = [
  understandingStage,
  stackDetectionStage,
  async (ctx: import('./types').PipelineContext) => {
    await bugsStage(ctx);
    await testingStage(ctx);
  },
  testGenerationStage,
  securityStage,
  dependenciesStage,
  architectureStage,
  codeQualityStage,
  performanceStage,
  scoringStage,
];

export function initPipeline(): void {
  registerPipelineStages(STAGE_HANDLERS, STAGE_NAMES);
}

// Auto-register on import
initPipeline();
