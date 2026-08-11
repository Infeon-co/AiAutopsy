import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue } from '@ai-autopsy/shared';
import { getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const CONTROLLER_PATTERN = /(?:controller|route|handler)/i;
const DB_PATTERN = /(?:pg\.|mysql|mongoose|prisma|knex|sequelize|createPool|query\s*\()/i;
const SERVICE_PATTERN = /(?:service|repository|repo)/i;

export function scanArchitecture(repoPath: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const files = getRepoFileTree(repoPath).filter((f) => /\.(ts|js|tsx|jsx)$/.test(f));

  for (const file of files) {
    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;

    const isController = CONTROLLER_PATTERN.test(file) || /class \w+Controller/.test(content);
    const hasDirectDb = DB_PATTERN.test(content);
    const hasServiceLayer = SERVICE_PATTERN.test(content);

    if (isController && hasDirectDb && !hasServiceLayer) {
      const lineNum = content.split('\n').findIndex((l) => DB_PATTERN.test(l)) + 1;
      issues.push({
        id: uuidv4(),
        severity: 'medium',
        category: 'architecture',
        title: 'Controller directly accesses database',
        description: `${path.basename(file)} bypasses the service/repository layer and queries the database directly.`,
        location: { file, line: lineNum || 1 },
        suggestion: 'Introduce a service layer: Controller → Service → Repository → Database.',
        fixable: false,
        ruleId: 'ARCH001',
      });
    }

    // Circular dependency heuristic: file A imports B and B imports A pattern
    const imports = content.match(/from ['"](\.[^'"]+)['"]/g) ?? [];
    for (const imp of imports) {
      const importPath = imp.match(/['"](\.[^'"]+)['"]/)?.[1];
      if (!importPath) continue;
      const resolved = path.normalize(path.join(path.dirname(file), importPath));
      const targetFile = files.find((f) => f.startsWith(resolved.replace(/\\/g, '/')));
      if (targetFile) {
        const targetContent = readFileSafe(path.join(repoPath, targetFile));
        if (targetContent?.includes(path.basename(file, path.extname(file)))) {
          issues.push({
            id: uuidv4(),
            severity: 'medium',
            category: 'architecture',
            title: 'Potential circular dependency',
            description: `${file} and ${targetFile} may import each other.`,
            location: { file, line: 1 },
            suggestion: 'Extract shared logic into a separate module to break the cycle.',
            fixable: false,
            ruleId: 'ARCH002',
          });
        }
      }
    }
  }

  return issues.slice(0, 15);
}

export async function architectureStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.issues.push(...scanArchitecture(ctx.repoPath));
}
