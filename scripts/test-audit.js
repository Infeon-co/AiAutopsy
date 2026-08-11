#!/usr/bin/env node
/**
 * Quick local smoke test — starts audit via API (API must already be running).
 * Usage: npm run test:audit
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
  console.log(`🔍 Auditing ${repoName}...`);

  const start = await fetch(`${API}/audit/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ repoPath: REPO, repoName }),
  }).then((r) => r.json());

  const runId = start.runId;
  if (!runId) {
    console.error('Failed to start audit:', start);
    process.exit(1);
  }

  let status = 'running';
  while (status === 'running') {
    await new Promise((r) => setTimeout(r, 1500));
    const res = await fetch(`${API}/audit/${runId}/status`).then((r) => r.json());
    status = res.run.status;
    process.stdout.write(`\r  ${res.run.progress.percent}% — ${res.run.progress.message}   `);
  }
  console.log('');

  if (status === 'failed') {
    console.error('❌ Audit failed');
    process.exit(1);
  }

  const { report } = await fetch(`${API}/audit/${runId}/report`).then((r) => r.json());
  const { scores, summary } = report;

  console.log('\n╔══════════════════════════════╗');
  console.log('║       CODEBASE HEALTH        ║');
  console.log('╠══════════════════════════════╣');
  console.log(`║ Score: ${String(scores.overall).padStart(3)}/100                ║`);
  console.log('╠══════════════════════════════╣');
  console.log(`║ 🐛 Issues     ${String(summary.totalIssues).padStart(3)}            ║`);
  console.log(`║ 🔴 Critical   ${String(summary.critical).padStart(3)}            ║`);
  console.log(`║ 🔧 Fixable    ${String(summary.fixable).padStart(3)}            ║`);
  console.log(`║ 🔐 Security   ${String(scores.security).padStart(3)}            ║`);
  console.log(`║ 🧪 Testing    ${String(scores.testing).padStart(3)}            ║`);
  console.log('╚══════════════════════════════╝\n');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
