import fs from 'fs';
import path from 'path';
import type { AuditHistoryEntry, AuditReport, AuditTrend } from '@ai-autopsy/shared';

const DATA_DIR = path.join(process.cwd(), 'audit-runs');

function ensureDir(): void {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function historyPath(repoName: string): string {
  const safe = repoName.replace(/[^a-zA-Z0-9-_]/g, '_');
  return path.join(DATA_DIR, `${safe}-history.json`);
}

export function saveToHistory(report: AuditReport): AuditHistoryEntry {
  ensureDir();
  const entry: AuditHistoryEntry = {
    runId: report.runId,
    repoName: report.repoName,
    completedAt: report.completedAt,
    scores: report.scores,
    summary: report.summary,
  };

  const file = historyPath(report.repoName);
  const existing: AuditHistoryEntry[] = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf-8'))
    : [];

  existing.unshift(entry);
  const trimmed = existing.slice(0, 50);
  fs.writeFileSync(file, JSON.stringify(trimmed, null, 2));

  // Also save full report
  fs.writeFileSync(
    path.join(DATA_DIR, `${report.runId}.json`),
    JSON.stringify(report, null, 2)
  );

  return entry;
}

export function getHistory(repoName?: string): AuditHistoryEntry[] {
  ensureDir();
  if (repoName) {
    const file = historyPath(repoName);
    if (!fs.existsSync(file)) return [];
    return JSON.parse(fs.readFileSync(file, 'utf-8'));
  }

  const all: AuditHistoryEntry[] = [];
  for (const file of fs.readdirSync(DATA_DIR)) {
    if (file.endsWith('-history.json')) {
      const entries = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf-8')) as AuditHistoryEntry[];
      all.push(...entries);
    }
  }
  return all.sort((a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime());
}

export function getTrend(repoName: string): AuditTrend {
  const entries = getHistory(repoName);
  const scoreDelta = entries.length >= 2
    ? entries[0].scores.overall - entries[1].scores.overall
    : 0;
  const issueDelta = entries.length >= 2
    ? entries[0].summary.totalIssues - entries[1].summary.totalIssues
    : 0;

  return { repoName, entries, scoreDelta, issueDelta };
}

export function loadReport(runId: string): AuditReport | null {
  const file = path.join(DATA_DIR, `${runId}.json`);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf-8'));
}
