#!/usr/bin/env node
/**
 * Security-only audit — fast scan for secrets, OWASP issues, and dependency CVEs.
 * Usage: npm run test:security
 */
const API = process.env.AI_AUTOPSY_API ?? 'http://127.0.0.1:3847';
const REPO = process.argv[2] ?? process.cwd();

async function main() {
  const health = await fetch(`${API}/health`).catch(() => null);
  if (!health?.ok) {
    console.error('❌ API offline. Start it first: npm run dev:api');
    process.exit(1);
  }

  const repoName = require('path').basename(REPO);
  console.log(`🔐 Security audit: ${repoName}...\n`);

  const res = await fetch(`${API}/audit/security`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repoPath: REPO, repoName }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    console.error('❌ Failed:', err.error ?? res.statusText);
    process.exit(1);
  }

  const { report } = await res.json();
  const { score, passed, summary, checks, issues } = report;

  const statusIcon = passed ? '✅ PASS' : '❌ FAIL';
  console.log('╔══════════════════════════════╗');
  console.log('║      SECURITY AUDIT          ║');
  console.log('╠══════════════════════════════╣');
  console.log(`║ Score: ${String(score).padStart(3)}/100  ${statusIcon.padEnd(14)}║`);
  console.log('╠══════════════════════════════╣');
  console.log(`║ 🔴 Critical   ${String(summary.critical).padStart(3)}            ║`);
  console.log(`║ 🟠 High       ${String(summary.high).padStart(3)}            ║`);
  console.log(`║ 🔑 Secrets    ${String(summary.secrets).padStart(3)}            ║`);
  console.log(`║ 📦 Dep CVEs   ${String(summary.dependencyVulns).padStart(3)}            ║`);
  console.log(`║ 🔧 Fixable    ${String(summary.fixable).padStart(3)}            ║`);
  console.log('╚══════════════════════════════╝\n');

  console.log('Configuration checks:');
  for (const check of checks) {
    const icon = check.status === 'pass' ? '✅' : check.status === 'fail' ? '❌' : '⚠️';
    console.log(`  ${icon} ${check.name}`);
  }

  if (issues.length > 0) {
    console.log(`\nTop security issues (${Math.min(issues.length, 10)} shown):`);
    for (const issue of issues.slice(0, 10)) {
      console.log(`  [${issue.severity.toUpperCase()}] ${issue.location.file}:${issue.location.line}`);
      console.log(`         ${issue.title}`);
    }
    if (issues.length > 10) console.log(`  ... and ${issues.length - 10} more`);
  } else {
    console.log('\n✅ No security issues found!');
  }

  console.log('');
  process.exit(passed ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
