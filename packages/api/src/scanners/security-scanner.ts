import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import type { AuditIssue, SecurityAuditReport } from '@ai-autopsy/shared';
import { findFiles, getRepoFileTree, readFileSafe } from '../pipeline/run-audit';

const SECRET_PATTERNS: Array<{ pattern: RegExp; name: string; severity: 'critical' | 'high' }> = [
  { pattern: /(?:api[_-]?key|apikey)\s*[:=]\s*['"]?[a-zA-Z0-9_\-]{20,}/gi, name: 'API Key', severity: 'critical' },
  { pattern: /sk-[a-zA-Z0-9]{20,}/g, name: 'OpenAI API Key', severity: 'critical' },
  { pattern: /sk-ant-[a-zA-Z0-9\-]{20,}/g, name: 'Anthropic API Key', severity: 'critical' },
  { pattern: /(?:secret|password|passwd|pwd)\s*[:=]\s*['"][^'"\s]{8,}/gi, name: 'Hardcoded Password', severity: 'critical' },
  { pattern: /AKIA[0-9A-Z]{16}/g, name: 'AWS Access Key', severity: 'critical' },
  { pattern: /ghp_[a-zA-Z0-9]{36}/g, name: 'GitHub Token', severity: 'critical' },
  { pattern: /gho_[a-zA-Z0-9]{36}/g, name: 'GitHub OAuth Token', severity: 'critical' },
  { pattern: /xox[baprs]-[a-zA-Z0-9\-]{10,}/g, name: 'Slack Token', severity: 'critical' },
  { pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, name: 'Private Key', severity: 'critical' },
  { pattern: /Bearer\s+[a-zA-Z0-9_\-\.]{20,}/g, name: 'Bearer Token', severity: 'high' },
  { pattern: /JWT[_-]?SECRET\s*[:=]\s*['"][^'"\s]{8,}/gi, name: 'JWT Secret', severity: 'critical' },
];

const SECURITY_PATTERNS: Array<{
  pattern: RegExp;
  title: string;
  description: string;
  suggestion: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  ruleId: string;
}> = [
  {
    pattern: /query\s*\(\s*[`'"].*\$\{/,
    title: 'Potential SQL injection',
    description: 'User input interpolated directly into SQL query.',
    suggestion: 'Use parameterized queries or an ORM with prepared statements.',
    severity: 'critical',
    ruleId: 'SEC001',
  },
  {
    pattern: /\+\s*(?:req\.|request\.|params\.|query\.|body\.)/,
    title: 'SQL string concatenation with user input',
    description: 'Building SQL via string concatenation can lead to SQL injection.',
    suggestion: 'Use parameterized queries. Never concatenate user input into SQL.',
    severity: 'critical',
    ruleId: 'SEC001b',
  },
  {
    pattern: /eval\s*\(/,
    title: 'Use of eval()',
    description: 'eval() executes arbitrary code and is a critical security risk.',
    suggestion: 'Remove eval(). Use JSON.parse for data or Function constructor only with trusted input.',
    severity: 'high',
    ruleId: 'SEC002',
  },
  {
    pattern: /new Function\s*\(/,
    title: 'Dynamic code execution via Function()',
    description: 'Creating functions from strings is equivalent to eval.',
    suggestion: 'Avoid dynamic code generation from user-controlled strings.',
    severity: 'high',
    ruleId: 'SEC002b',
  },
  {
    pattern: /innerHTML\s*=/,
    title: 'Potential XSS via innerHTML',
    description: 'Setting innerHTML with untrusted data can lead to XSS.',
    suggestion: 'Use textContent or sanitize with DOMPurify.',
    severity: 'high',
    ruleId: 'SEC003',
  },
  {
    pattern: /document\.write\s*\(/,
    title: 'XSS via document.write()',
    description: 'document.write with dynamic content can inject malicious scripts.',
    suggestion: 'Use DOM APIs (createElement, textContent) instead.',
    severity: 'high',
    ruleId: 'SEC003b',
  },
  {
    pattern: /dangerouslySetInnerHTML/,
    title: 'React dangerouslySetInnerHTML',
    description: 'Rendering raw HTML in React can lead to XSS.',
    suggestion: 'Sanitize HTML with DOMPurify before rendering.',
    severity: 'medium',
    ruleId: 'SEC004',
  },
  {
    pattern: /cors\s*\(\s*\{[^}]*origin\s*:\s*['"]?\*['"]?/,
    title: 'Permissive CORS (allow all origins)',
    description: 'CORS wildcard exposes APIs to any domain.',
    suggestion: 'Restrict CORS to specific trusted origins.',
    severity: 'medium',
    ruleId: 'SEC005',
  },
  {
    pattern: /exec\s*\(\s*(?:req\.|request\.|\$\{|\+)/,
    title: 'Command injection via exec()',
    description: 'Executing shell commands with user input is dangerous.',
    suggestion: 'Use execFile with argument arrays. Never pass user input to shell.',
    severity: 'critical',
    ruleId: 'SEC006',
  },
  {
    pattern: /child_process\.(?:exec|spawn)\([^)]*(?:req\.|request\.|\$\{)/,
    title: 'Command injection via child_process',
    description: 'Spawning processes with user-controlled input.',
    suggestion: 'Validate and sanitize input. Use execFile with fixed commands.',
    severity: 'critical',
    ruleId: 'SEC006b',
  },
  {
    pattern: /rejectUnauthorized\s*:\s*false/,
    title: 'TLS certificate verification disabled',
    description: 'Disabling SSL verification enables man-in-the-middle attacks.',
    suggestion: 'Remove rejectUnauthorized: false. Fix certificate issues properly.',
    severity: 'high',
    ruleId: 'SEC007',
  },
  {
    pattern: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"]?0/,
    title: 'NODE_TLS_REJECT_UNAUTHORIZED disabled',
    description: 'Global TLS verification disabled — all HTTPS connections are insecure.',
    suggestion: 'Never disable TLS verification in production.',
    severity: 'critical',
    ruleId: 'SEC007b',
  },
  {
    pattern: /createHash\s*\(\s*['"]md5['"]\s*\)/,
    title: 'Weak hash algorithm (MD5)',
    description: 'MD5 is cryptographically broken and unsuitable for security.',
    suggestion: 'Use bcrypt, scrypt, or argon2 for passwords. SHA-256 for checksums.',
    severity: 'high',
    ruleId: 'SEC008',
  },
  {
    pattern: /createHash\s*\(\s*['"]sha1['"]\s*\).*(?:password|passwd)/i,
    title: 'SHA1 used for password hashing',
    description: 'SHA1 is too fast and vulnerable to brute-force for passwords.',
    suggestion: 'Use bcrypt, scrypt, or argon2 for password hashing.',
    severity: 'high',
    ruleId: 'SEC008b',
  },
  {
    pattern: /(?:findOne|find|update)\(\s*\{[^}]*\$(?:where|regex|gt|lt|ne)/,
    title: 'Potential NoSQL injection',
    description: 'MongoDB operators from user input can manipulate queries.',
    suggestion: 'Validate input types. Use mongoose schema validation or sanitize operators.',
    severity: 'high',
    ruleId: 'SEC009',
  },
  {
    pattern: /http:\/\/(?!localhost|127\.0\.0\.1)/,
    title: 'Insecure HTTP URL (non-localhost)',
    description: 'Data transmitted over unencrypted HTTP can be intercepted.',
    suggestion: 'Use HTTPS for all external API calls and production URLs.',
    severity: 'medium',
    ruleId: 'SEC010',
  },
  {
    pattern: /secure\s*:\s*false/,
    title: 'Insecure cookie configuration',
    description: 'Cookies without secure flag can be intercepted over HTTP.',
    suggestion: 'Set secure: true and httpOnly: true on session cookies.',
    severity: 'medium',
    ruleId: 'SEC011',
  },
  {
    pattern: /path\.join\([^)]*(?:req\.|request\.|\$\{)/,
    title: 'Potential path traversal',
    description: 'Building file paths from user input can allow directory traversal.',
    suggestion: 'Validate paths. Use path.resolve and check result stays within allowed directory.',
    severity: 'high',
    ruleId: 'SEC012',
  },
  {
    pattern: /(?:NEXT_PUBLIC_|VITE_|REACT_APP_)\w*(?:SECRET|KEY|TOKEN|PASSWORD|PRIVATE)/i,
    title: 'Secret exposed via client-side env variable',
    description: 'Client-bundled env vars (NEXT_PUBLIC_, VITE_, REACT_APP_) are visible in the browser.',
    suggestion: 'Keep secrets server-side only. Never use public env prefixes for sensitive values.',
    severity: 'critical',
    ruleId: 'SEC013',
  },
];

const SKIP_LINE = /(?:example|placeholder|test|mock|dummy|xxx|your-|changeme|sample)/i;

function scanFileForSecrets(filePath: string, content: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const lines = content.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//') || line.trim().startsWith('*') || line.trim().startsWith('#')) continue;
    if (SKIP_LINE.test(line)) continue;

    for (const { pattern, name, severity } of SECRET_PATTERNS) {
      pattern.lastIndex = 0;
      if (pattern.test(line)) {
        issues.push({
          id: uuidv4(),
          severity,
          category: 'security',
          title: `Hardcoded ${name} detected`,
          description: `Potential ${name.toLowerCase()} found in source code.`,
          location: { file: filePath, line: i + 1 },
          suggestion: 'Move to environment variables. Rotate the exposed secret immediately.',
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
          fixable: ['SEC005', 'SEC010', 'SEC011'].includes(rule.ruleId),
          ruleId: rule.ruleId,
        });
      }
    }
  }

  return issues;
}

export function scanSecurity(repoPath: string): AuditIssue[] {
  const issues: AuditIssue[] = [];
  const codeFiles = getRepoFileTree(repoPath).filter(
    (f) =>
      /\.(ts|tsx|js|jsx|py|go|rs|java|toml|cfg|conf|properties)$/.test(f) &&
      !f.includes('node_modules') &&
      !f.includes('dist') &&
      !f.includes('audit-runs') &&
      !f.includes('.test.') &&
      !f.includes('.spec.') &&
      !f.includes('security-scanner')
  );

  for (const file of codeFiles) {
    const content = readFileSafe(path.join(repoPath, file));
    if (!content) continue;
    issues.push(...scanFileForSecrets(file, content));
    issues.push(...scanFileForVulnerabilities(file, content));
  }

  const envFiles = findFiles(repoPath, /^\.env(?!\.example)/);
  for (const file of envFiles) {
    issues.push({
      id: uuidv4(),
      severity: 'critical',
      category: 'security',
      title: '.env file committed to repository',
      description: 'Environment files with secrets must not be committed to version control.',
      location: { file, line: 1 },
      suggestion: 'Add .env to .gitignore, remove from git history, and rotate all secrets.',
      fixable: true,
      ruleId: 'SEC-ENV',
    });
  }

  return dedupeIssues(issues);
}

function dedupeIssues(issues: AuditIssue[]): AuditIssue[] {
  const seen = new Set<string>();
  return issues.filter((issue) => {
    const key = `${issue.location.file}:${issue.location.line}:${issue.ruleId}:${issue.title}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function securityStage(ctx: import('../pipeline/types').PipelineContext): Promise<void> {
  ctx.issues.push(...scanSecurity(ctx.repoPath));
}
