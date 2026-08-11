import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue } from '@ai-autopsy/shared';
import { findFiles, getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const SECRET_PATTERNS: Array<{ pattern: RegExp; name: string; severity: 'critical' | 'high' }> = [
  { pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*['"]?[a-zA-Z0-9_\-]{20,}/gi, name: 'API Key', severity: 'critical' },
  { pattern: /sk-[a-zA-Z0-9]{20,}/g, name: 'OpenAI API Key', severity: 'critical' },
  { pattern: /(?:secret|password|passwd|pwd)\s*[:=]\s*['"][^'"\s]{8,}/gi, name: 'Hardcoded Password', severity: 'critical' },
  { pattern: /AKIA[0-9A-Z]{16}/g, name: 'AWS Access Key', severity: 'critical' },
  { pattern: /ghp_[a-zA-Z0-9]{36}/g, name: 'GitHub Token', severity: 'critical' },
  { pattern: /Bearer\s+[a-zA-Z0-9_\-\.]{20,}/g, name: 'Bearer Token', severity: 'high' },
];

const SECURITY_PATTERNS: Array<{
  pattern: RegExp;
  title: string;
  description: string;
  suggestion: string;
  severity: 'critical' | 'high' | 'medium';
  ruleId: string;
}> = [
  {
    pattern: /query\s*\(\s*[`'"].*\$\{/,
    title: 'Potential SQL injection',
    description: 'User input may be interpolated directly into SQL query.',
    suggestion: 'Use parameterized queries or an ORM with prepared statements.',
    severity: 'critical',
    ruleId: 'SEC001',
  },
  {
    pattern: /eval\s*\(/,
    title: 'Use of eval()',
    description: 'eval() executes arbitrary code and is a security risk.',
    suggestion: 'Remove eval() and use safe alternatives like JSON.parse for data.',
    severity: 'high',
    ruleId: 'SEC002',
  },
  {
    pattern: /innerHTML\s*=/,
    title: 'Potential XSS via innerHTML',
    description: 'Setting innerHTML with untrusted data can lead to XSS.',
    suggestion: 'Use textContent or sanitize HTML with a library like DOMPurify.',
    severity: 'high',
    ruleId: 'SEC003',
  },
  {
    pattern: /dangerouslySetInnerHTML/,
    title: 'React dangerouslySetInnerHTML',
    description: 'Rendering raw HTML in React can lead to XSS if data is untrusted.',
    suggestion: 'Sanitize HTML content before rendering or avoid raw HTML.',
    severity: 'medium',
    ruleId: 'SEC004',
  },
  {
    pattern: /cors\s*\(\s*\{[^}]*origin\s*:\s*['"]?\*['"]?/,
    title: 'Permissive CORS configuration',
    description: 'CORS allows all origins which may expose APIs to unauthorized domains.',
    suggestion: 'Restrict CORS to specific trusted origins.',
    severity: 'medium',
    ruleId: 'SEC005',
  },
];

function scanFileForSecrets(filePath: string, content: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//') || line.includes('example') || line.includes('placeholder')) continue;

    for (const { pattern, name, severity } of SECRET_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(line)) {
        issues.push({
          id: uuidv4(),
          severity,
          category: 'security',
          title: `Hardcoded ${name} detected`,
          description: `A potential ${name.toLowerCase()} was found in source code.`,
          location: { file: filePath, line: i + 1 },
          suggestion: 'Move secrets to environment variables and add the file to .gitignore.',
          fixable: false,
          ruleId: 'SEC-SECRET',
        });
      }
    }
  }

  return issues;
}

function scanFileForVulnerabilities(filePath: string, content: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const rule of SECURITY_PATTERNS) {
      rule.pattern.lastIndex = 0;
      if (rule.pattern.test(line)) {
        issues.push({
          id: uuidv4(),
          severity: rule.severity,
          category: 'security',
          title: rule.title,
          description: rule.description,
          location: { file: filePath, line: i + 1 },
          suggestion: rule.suggestion,
          fixable: rule.severity !== 'critical',
          ruleId: rule.ruleId,
        });
      }
    }
  }

  return issues;
}

export function scanSecurity(repoPath: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const codeFiles = getRepoFileTree(repoPath).filter((f) =>
    /\.(ts|tsx|js|jsx|py|go|rs|java|env)$/.test(f) && !f.includes('node_modules')
  );

  for (const file of codeFiles) {
    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;
    issues.push(...scanFileForSecrets(file, content));
    issues.push(...scanFileForVulnerabilities(file, content));
  }

  // Check .env files specifically
  const envFiles = findFiles(repoPath, /^\.env(?!\.example)/);
  for (const file of envFiles) {
    issues.push({
      id: uuidv4(),
      severity: 'critical',
      category: 'security',
      title: '.env file committed to repository',
      description: 'Environment files with secrets should not be committed.',
      location: { file, line: 1 },
      suggestion: 'Add .env to .gitignore and rotate any exposed secrets.',
      fixable: true,
      ruleId: 'SEC-ENV',
    });
  }

  return dedupeIssues(issues);
}

function dedupeIssues(issues: AuditIssue[]): AuditIssue[] {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.location.file}:${issue.location.line}:${issue.ruleId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function securityStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  const found = scanSecurity(ctx.repoPath);
  ctx.issues.push(...found);
}
