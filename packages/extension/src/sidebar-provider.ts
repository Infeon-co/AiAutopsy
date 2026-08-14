import * as vscode from 'vscode';
import type { AuditHistoryEntry, AuditReport, AuditRun, AuditTrend, GitHubUser, SecurityAuditReport } from '@ai-autopsy/shared';
import { CATEGORY_ICONS, SEVERITY_COLORS } from '@ai-autopsy/shared';

export type SidebarState =
  | {
      type: 'idle';
      repoName: string;
      apiConnected: boolean;
      githubUser?: GitHubUser;
      history?: AuditHistoryEntry[];
      trend?: AuditTrend;
    }
  | { type: 'running'; run: AuditRun; repoName: string }
  | {
      type: 'complete';
      report: AuditReport;
      runId: string;
      githubConnected: boolean;
      history?: AuditHistoryEntry[];
    }
  | { type: 'error'; message: string; repoName: string }
  | { type: 'security'; report: SecurityAuditReport; repoName: string };

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'aiAutopsy.sidebar';

  private view?: vscode.WebviewView;
  private state: SidebarState = { type: 'idle', repoName: '', apiConnected: false };

  constructor(private readonly extensionUri: vscode.Uri) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };
    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((msg: { type: string; payload?: unknown }) => {
      const handlers: Record<string, () => void> = {
        securityAudit: () => vscode.commands.executeCommand('aiAutopsy.securityAudit'),
        fullAudit: () => vscode.commands.executeCommand('aiAutopsy.fullAudit'),
        connectGitHub: () => vscode.commands.executeCommand('aiAutopsy.connectGitHub'),
        exportReport: () => vscode.commands.executeCommand('aiAutopsy.exportReport'),
        fixAllSafe: () => vscode.commands.executeCommand('aiAutopsy.fixAllSafe'),
        createPr: () => vscode.commands.executeCommand('aiAutopsy.createPr'),
        refresh: () => this.postState(),
      };

      if (msg.type === 'openIssue') {
        vscode.commands.executeCommand('aiAutopsy.openIssue', msg.payload);
      } else if (msg.type === 'fixIssue') {
        vscode.commands.executeCommand('aiAutopsy.fixIssue', msg.payload);
      } else {
        handlers[msg.type]?.();
      }
    });
  }

  updateState(state: SidebarState): void {
    this.state = state;
    this.postState();
  }

  private postState(): void {
    this.view?.webview.postMessage({ type: 'state', payload: this.state });
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = getNonce();
    const csp = `default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';`;

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <style>${getStyles()}</style>
</head>
<body>
  <header><h1>🛡️ AiAutopsy</h1><p class="tagline">One-click codebase audit</p></header>
  <div id="content"><div class="loading">Loading...</div></div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let state = null;
    let filterSev = 'all';
    let filterCat = 'all';

    window.addEventListener('message', (e) => {
      if (e.data.type === 'state') { state = e.data.payload; render(); }
    });

    function render() {
      const el = document.getElementById('content');
      if (!state) return;
      const renderers = { idle: renderIdle, running: renderRunning, complete: renderComplete, error: renderError, security: renderSecurity };
      el.innerHTML = renderers[state.type](state);
      bindEvents();
    }

    function renderGitHub(s) {
      if (s.githubUser) {
        return '<div class="github-badge">🐙 @' + s.githubUser.login + '</div>';
      }
      return '<button class="btn-secondary" id="githubBtn">🔗 Connect GitHub</button>';
    }

    function renderHistory(history, trend) {
      if (!history || history.length === 0) return '';
      let html = '<div class="history-section"><h3>📈 Audit History</h3>';
      if (trend) {
        const delta = trend.scoreDelta;
        const arrow = delta > 0 ? '↑' : delta < 0 ? '↓' : '→';
        const color = delta > 0 ? '#22c55e' : delta < 0 ? '#ef4444' : '#888';
        html += '<div class="trend">Score trend: <span style="color:' + color + '">' + arrow + ' ' + Math.abs(delta) + ' pts</span></div>';
      }
      html += history.slice(0, 5).map(h =>
        '<div class="history-row"><span>' + new Date(h.completedAt).toLocaleDateString() + '</span><strong>' + h.scores.overall + '/100</strong><small>' + h.summary.totalIssues + ' issues</small></div>'
      ).join('');
      html += '</div>';
      return html;
    }

    function renderIdle(s) {
      const apiStatus = s.apiConnected
        ? '<span class="badge ok">API Connected</span>'
        : '<span class="badge err">API Offline</span>';
      return '<div class="repo-info"><strong>' + (s.repoName || 'No workspace') + '</strong> ' + apiStatus + '</div>'
        + renderGitHub(s)
        + renderHistory(s.history, s.trend)
        + '<button class="btn-primary" id="auditBtn"' + (!s.apiConnected ? ' disabled' : '') + '>🚀 Full Codebase Audit</button>'
        + '<button class="btn-security" id="securityBtn"' + (!s.apiConnected ? ' disabled' : '') + '>🔐 Security Audit</button>'
        + (!s.apiConnected ? '<p class="hint">Start the API: <code>npm run dev:api</code></p>' : '');
    }

    function renderSecurity(s) {
      const r = s.report;
      const statusColor = r.passed ? '#22c55e' : '#ef4444';
      const checks = r.checks.map(c => {
        const icon = c.status === 'pass' ? '✅' : c.status === 'fail' ? '❌' : '⚠️';
        return '<div class="check-row">' + icon + ' <span>' + c.name + '</span></div>';
      }).join('');
      const colors = ${JSON.stringify(SEVERITY_COLORS)};
      const issues = r.issues.slice(0, 20).map(issue =>
        '<div class="issue"><div class="issue-header"><span class="sev" style="color:' + colors[issue.severity] + '">' + issue.severity.toUpperCase() + '</span></div>'
        + '<div class="issue-title">' + issue.title + '</div>'
        + '<div class="issue-loc">' + issue.location.file + ':' + issue.location.line + '</div>'
        + (issue.suggestion ? '<div class="issue-fix">💡 ' + issue.suggestion + '</div>' : '')
        + '<button class="btn-sm view-code" data-file="' + issue.location.file + '" data-line="' + issue.location.line + '">View Code</button></div>'
      ).join('');
      return '<div class="health-card"><div class="health-score" style="color:' + statusColor + '">' + r.score + '<span>/100</span></div>'
        + '<div class="health-label">SECURITY ' + (r.passed ? 'PASS ✅' : 'FAIL ❌') + '</div></div>'
        + '<div class="summary-grid">'
        + '<div class="stat"><span>🔴</span><strong>' + r.summary.critical + '</strong><small>Critical</small></div>'
        + '<div class="stat"><span>🟠</span><strong>' + r.summary.high + '</strong><small>High</small></div>'
        + '<div class="stat"><span>🔑</span><strong>' + r.summary.secrets + '</strong><small>Secrets</small></div>'
        + '<div class="stat"><span>📦</span><strong>' + r.summary.dependencyVulns + '</strong><small>CVEs</small></div></div>'
        + '<h3>Config Checks</h3><div class="checks">' + checks + '</div>'
        + '<div class="actions"><button class="btn-security" id="securityBtn">🔄 Re-run Security</button>'
        + '<button class="btn-primary" id="auditBtn">🚀 Full Audit</button></div>'
        + '<h3>Security Issues (' + r.issues.length + ')</h3>'
        + '<div class="issues-list">' + (issues || '<p class="hint">No issues found! 🎉</p>') + '</div>';
    }

    function renderRunning(s) {
      const p = s.run.progress;
      return '<div class="progress-card"><div class="progress-label">' + (p.message || 'Running...') + '</div>'
        + '<div class="progress-bar"><div class="progress-fill" style="width:' + p.percent + '%"></div></div>'
        + '<div class="progress-pct">' + p.percent + '%</div></div>'
        + '<p class="hint">Auditing <strong>' + s.repoName + '</strong>...</p>';
    }

    function renderComplete(s) {
      const r = s.report;
      const sc = r.scores;
      const bar = (n) => '█'.repeat(Math.round(n/5)) + '░'.repeat(20 - Math.round(n/5));
      const icons = ${JSON.stringify(CATEGORY_ICONS)};
      const colors = ${JSON.stringify(SEVERITY_COLORS)};

      let filtered = r.issues;
      if (filterSev !== 'all') filtered = filtered.filter(i => i.severity === filterSev);
      if (filterCat !== 'all') filtered = filtered.filter(i => i.category === filterCat);

      const scoreRows = [['Security', sc.security], ['Testing', sc.testing], ['Architecture', sc.architecture],
        ['Performance', sc.performance], ['Code Quality', sc.codeQuality], ['Dependencies', sc.dependencies]]
        .map(([l, v]) => '<div class="score-row"><span>' + l + '</span><span class="score-bar">' + bar(v) + '</span><span>' + v + '</span></div>').join('');

      const issues = filtered.slice(0, 30).map(issue => {
        const fixBtn = issue.fixable
          ? '<button class="btn-sm fix-btn" data-issue="' + issue.id + '">🔧 Generate Fix</button>' : '';
        return '<div class="issue"><div class="issue-header">'
          + '<span class="sev" style="color:' + colors[issue.severity] + '">' + issue.severity.toUpperCase() + '</span>'
          + '<span class="cat">' + (icons[issue.category] || '') + ' ' + issue.category + '</span></div>'
          + '<div class="issue-title">' + issue.title + '</div>'
          + '<div class="issue-loc">' + issue.location.file + ':' + issue.location.line + '</div>'
          + (issue.suggestion ? '<div class="issue-fix">💡 ' + issue.suggestion + '</div>' : '')
          + '<div class="issue-actions">'
          + '<button class="btn-sm view-code" data-file="' + issue.location.file + '" data-line="' + issue.location.line + '">View Code</button>'
          + fixBtn + '</div></div>';
      }).join('');

      const testGen = r.testGeneration && r.testGeneration.applied > 0
        ? '<div class="stack-info">🧪 Generated ' + r.testGeneration.applied + ' test file(s)</div>' : '';

      const fixableCount = r.summary.fixable;

      return '<div class="health-card"><div class="health-score">' + sc.overall + '<span>/100</span></div><div class="health-label">CODEBASE HEALTH</div></div>'
        + '<div class="scores">' + scoreRows + '</div>'
        + '<div class="summary-grid">'
        + '<div class="stat"><span>🐛</span><strong>' + r.summary.totalIssues + '</strong><small>Issues</small></div>'
        + '<div class="stat"><span>🔴</span><strong>' + r.summary.critical + '</strong><small>Critical</small></div>'
        + '<div class="stat"><span>🧪</span><strong>' + (r.testResults.ran ? r.testResults.passed + '/' + r.testResults.total : 'N/A') + '</strong><small>Tests</small></div>'
        + '<div class="stat"><span>🔧</span><strong>' + fixableCount + '</strong><small>Fixable</small></div></div>'
        + '<div class="stack-info"><strong>Stack:</strong> ' + r.stack.summary + '</div>'
        + testGen
        + renderHistory(s.history)
        + '<div class="actions">'
        + '<button class="btn-primary" id="auditBtn">🔄 Re-run Audit</button>'
        + (fixableCount > 0 ? '<button class="btn-fix" id="fixAllBtn">🔧 Fix All Safe Issues (' + fixableCount + ')</button>' : '')
        + (s.githubConnected ? '<button class="btn-secondary" id="createPrBtn">📤 Create GitHub PR</button>' : '')
        + '<button class="btn-secondary" id="exportBtn">📄 Export Report</button></div>'
        + '<div class="filters"><select id="filterSev"><option value="all">All severities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>'
        + '<select id="filterCat"><option value="all">All categories</option><option value="bugs">Bugs</option><option value="security">Security</option><option value="testing">Testing</option><option value="dependencies">Dependencies</option><option value="architecture">Architecture</option><option value="code-quality">Code Quality</option><option value="performance">Performance</option></select></div>'
        + '<h3>Issues (' + filtered.length + ')</h3>'
        + '<div class="issues-list">' + (issues || '<p class="hint">No issues found! 🎉</p>') + '</div>';
    }

    function renderError(s) {
      return '<div class="error-card">❌ ' + s.message + '</div><button class="btn-primary" id="auditBtn">🔄 Try Again</button>';
    }

    function bindEvents() {
      document.getElementById('auditBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'fullAudit' }));
      document.getElementById('securityBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'securityAudit' }));
      document.getElementById('githubBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'connectGitHub' }));
      document.getElementById('exportBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'exportReport' }));
      document.getElementById('fixAllBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'fixAllSafe' }));
      document.getElementById('createPrBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'createPr' }));
      document.getElementById('filterSev')?.addEventListener('change', (e) => { filterSev = e.target.value; render(); });
      document.getElementById('filterCat')?.addEventListener('change', (e) => { filterCat = e.target.value; render(); });
      document.querySelectorAll('.view-code').forEach(btn => {
        btn.addEventListener('click', () => vscode.postMessage({ type: 'openIssue', payload: { file: btn.dataset.file, line: Number(btn.dataset.line) } }));
      });
      document.querySelectorAll('.fix-btn').forEach(btn => {
        btn.addEventListener('click', () => vscode.postMessage({
          type: 'fixIssue',
          payload: { runId: state.runId, issueId: btn.dataset.issue }
        }));
      });
    }

    vscode.postMessage({ type: 'refresh' });
  </script>
</body>
</html>`;
  }
}

function getStyles(): string {
  return `
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-sideBar-background); padding: 12px; }
    header { margin-bottom: 16px; }
    header h1 { font-size: 16px; font-weight: 600; }
    .tagline { font-size: 11px; opacity: 0.7; margin-top: 2px; }
    .repo-info { margin-bottom: 12px; font-size: 12px; }
    .badge { font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-left: 6px; }
    .badge.ok { background: #166534; color: #bbf7d0; }
    .badge.err { background: #991b1b; color: #fecaca; }
    .github-badge { font-size: 12px; padding: 6px 10px; background: var(--vscode-editor-background); border-radius: 6px; margin-bottom: 8px; }
    .btn-primary { width: 100%; padding: 10px; border: none; border-radius: 6px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); font-size: 13px; font-weight: 600; cursor: pointer; margin-bottom: 8px; }
    .btn-primary:hover { background: var(--vscode-button-hoverBackground); }
    .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-secondary { width: 100%; padding: 8px; border: 1px solid var(--vscode-button-border, #555); border-radius: 6px; background: transparent; color: var(--vscode-foreground); font-size: 12px; cursor: pointer; margin-bottom: 6px; }
    .btn-fix { width: 100%; padding: 8px; border: none; border-radius: 6px; background: #166534; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; margin-bottom: 6px; }
    .btn-security { width: 100%; padding: 8px; border: none; border-radius: 6px; background: #7c2d12; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; margin-bottom: 6px; }
    .checks { margin-bottom: 12px; }
    .check-row { font-size: 11px; padding: 4px 0; }
    .btn-sm { padding: 3px 8px; font-size: 10px; border: none; border-radius: 4px; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); cursor: pointer; margin-right: 4px; }
    .issue-actions { margin-top: 6px; display: flex; gap: 4px; flex-wrap: wrap; }
    .hint { font-size: 11px; opacity: 0.7; margin-top: 8px; }
    .progress-bar { height: 6px; background: #333; border-radius: 3px; overflow: hidden; margin: 6px 0; }
    .progress-fill { height: 100%; background: #007acc; transition: width 0.3s; }
    .health-card { text-align: center; padding: 16px; background: var(--vscode-editor-background); border-radius: 8px; margin-bottom: 12px; }
    .health-score { font-size: 42px; font-weight: 700; color: var(--vscode-textLink-foreground); }
    .health-score span { font-size: 18px; opacity: 0.5; }
    .health-label { font-size: 10px; letter-spacing: 2px; opacity: 0.6; }
    .scores { margin-bottom: 12px; }
    .score-row { display: flex; align-items: center; gap: 6px; font-size: 11px; margin-bottom: 3px; }
    .score-row span:first-child { width: 80px; }
    .score-bar { flex: 1; font-family: monospace; font-size: 10px; opacity: 0.8; }
    .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
    .stat { text-align: center; padding: 8px; background: var(--vscode-editor-background); border-radius: 6px; }
    .stat strong { display: block; font-size: 18px; }
    .stat small { font-size: 10px; opacity: 0.6; }
    .stack-info { font-size: 11px; padding: 8px; background: var(--vscode-editor-background); border-radius: 6px; margin-bottom: 12px; }
    .actions { margin-bottom: 12px; }
    .filters { display: flex; gap: 6px; margin-bottom: 12px; }
    .filters select { flex: 1; font-size: 11px; padding: 4px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); border: 1px solid var(--vscode-input-border); border-radius: 4px; }
    .history-section { margin-bottom: 12px; padding: 8px; background: var(--vscode-editor-background); border-radius: 6px; }
    .history-section h3 { font-size: 12px; margin-bottom: 6px; }
    .history-row { display: flex; justify-content: space-between; font-size: 11px; padding: 3px 0; border-bottom: 1px solid var(--vscode-widget-border, #333); }
    .trend { font-size: 11px; margin-bottom: 6px; }
    h3 { font-size: 13px; margin-bottom: 8px; }
    .issues-list { max-height: 350px; overflow-y: auto; }
    .issue { padding: 10px; margin-bottom: 8px; background: var(--vscode-editor-background); border-radius: 6px; border-left: 3px solid var(--vscode-textLink-foreground); }
    .issue-header { display: flex; gap: 8px; margin-bottom: 4px; }
    .sev { font-size: 10px; font-weight: 700; }
    .cat { font-size: 10px; opacity: 0.6; }
    .issue-title { font-size: 12px; font-weight: 600; }
    .issue-loc { font-size: 10px; opacity: 0.6; font-family: monospace; }
    .issue-fix { font-size: 11px; margin-top: 4px; opacity: 0.8; }
    .error-card { padding: 12px; background: #991b1b33; border-radius: 6px; margin-bottom: 12px; font-size: 12px; }
    .loading { opacity: 0.5; font-size: 12px; }
  `;
}

function getNonce(): string {
  let text = '';
  for (let i = 0; i < 32; i++) text += 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'.charAt(Math.floor(Math.random() * 62));
  return text;
}
