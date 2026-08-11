import * as vscode from 'vscode';
import type { AuditReport, AuditRun } from '@ai-autopsy/shared';
import { CATEGORY_ICONS, SEVERITY_COLORS } from '@ai-autopsy/shared';

export type SidebarState =
  | { type: 'idle'; repoName: string; apiConnected: boolean }
  | { type: 'running'; run: AuditRun; repoName: string }
  | { type: 'complete'; report: AuditReport }
  | { type: 'error'; message: string; repoName: string };

export class SidebarProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'aiAutopsy.sidebar';

  private view?: vscode.WebviewView;
  private state: SidebarState = { type: 'idle', repoName: '', apiConnected: false };

  constructor(private readonly extensionUri: vscode.Uri) {}

  resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = this.getHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage((msg: { type: string; payload?: unknown }) => {
      switch (msg.type) {
        case 'fullAudit':
          vscode.commands.executeCommand('aiAutopsy.fullAudit');
          break;
        case 'openIssue':
          vscode.commands.executeCommand('aiAutopsy.openIssue', msg.payload);
          break;
        case 'exportReport':
          vscode.commands.executeCommand('aiAutopsy.exportReport');
          break;
        case 'refresh':
          this.postState();
          break;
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
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AiAutopsy</title>
  <style>${getStyles()}</style>
</head>
<body>
  <div id="app">
    <header>
      <h1>🛡️ AiAutopsy</h1>
      <p class="tagline">One-click codebase audit</p>
    </header>
    <div id="content"><div class="loading">Loading...</div></div>
  </div>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    let state = null;

    window.addEventListener('message', (e) => {
      if (e.data.type === 'state') {
        state = e.data.payload;
        render();
      }
    });

    function render() {
      const el = document.getElementById('content');
      if (!state) return;

      if (state.type === 'idle') {
        el.innerHTML = renderIdle(state);
      } else if (state.type === 'running') {
        el.innerHTML = renderRunning(state);
      } else if (state.type === 'complete') {
        el.innerHTML = renderComplete(state);
      } else if (state.type === 'error') {
        el.innerHTML = renderError(state);
      }
      bindEvents();
    }

    function renderIdle(s) {
      const apiStatus = s.apiConnected
        ? '<span class="badge ok">API Connected</span>'
        : '<span class="badge err">API Offline</span>';
      return \`
        <div class="repo-info">
          <strong>\${s.repoName || 'No workspace'}</strong>
          \${apiStatus}
        </div>
        <button class="btn-primary" id="auditBtn" \${!s.apiConnected ? 'disabled' : ''}>
          🚀 Full Codebase Audit
        </button>
        \${!s.apiConnected ? '<p class="hint">Start the API: <code>npm run dev:api</code></p>' : ''}
      \`;
    }

    function renderRunning(s) {
      const p = s.run.progress;
      return \`
        <div class="progress-card">
          <div class="progress-label">\${p.message || 'Running...'}</div>
          <div class="progress-bar"><div class="progress-fill" style="width:\${p.percent}%"></div></div>
          <div class="progress-pct">\${p.percent}%</div>
        </div>
        <p class="hint">Auditing <strong>\${s.repoName}</strong>...</p>
      \`;
    }

    function renderComplete(s) {
      const r = s.report;
      const sc = r.scores;
      const bar = (n) => '█'.repeat(Math.round(n/5)) + '░'.repeat(20 - Math.round(n/5));

      const scoreRows = [
        ['Security', sc.security], ['Testing', sc.testing],
        ['Architecture', sc.architecture], ['Performance', sc.performance],
        ['Code Quality', sc.codeQuality], ['Dependencies', sc.dependencies]
      ].map(([label, val]) =>
        \`<div class="score-row"><span>\${label}</span><span class="score-bar">\${bar(val)}</span><span>\${val}</span></div>\`
      ).join('');

      const icons = ${JSON.stringify(CATEGORY_ICONS)};
      const colors = ${JSON.stringify(SEVERITY_COLORS)};

      const issues = r.issues.slice(0, 30).map((issue, i) => \`
        <div class="issue" data-idx="\${i}">
          <div class="issue-header">
            <span class="sev" style="color:\${colors[issue.severity]}">\${issue.severity.toUpperCase()}</span>
            <span class="cat">\${icons[issue.category] || ''} \${issue.category}</span>
          </div>
          <div class="issue-title">\${issue.title}</div>
          <div class="issue-loc">\${issue.location.file}:\${issue.location.line}</div>
          \${issue.suggestion ? '<div class="issue-fix">💡 ' + issue.suggestion + '</div>' : ''}
          <button class="btn-sm view-code" data-file="\${issue.location.file}" data-line="\${issue.location.line}">View Code</button>
        </div>
      \`).join('');

      return \`
        <div class="health-card">
          <div class="health-score">\${sc.overall}<span>/100</span></div>
          <div class="health-label">CODEBASE HEALTH</div>
        </div>
        <div class="scores">\${scoreRows}</div>
        <div class="summary-grid">
          <div class="stat"><span>🐛</span><strong>\${r.summary.totalIssues}</strong><small>Issues</small></div>
          <div class="stat"><span>🔴</span><strong>\${r.summary.critical}</strong><small>Critical</small></div>
          <div class="stat"><span>🧪</span><strong>\${r.testResults.ran ? r.testResults.passed + '/' + r.testResults.total : 'N/A'}</strong><small>Tests</small></div>
          <div class="stat"><span>📦</span><strong>\${r.dependencyResults.vulnerable}</strong><small>Vulns</small></div>
        </div>
        <div class="stack-info">
          <strong>Stack:</strong> \${r.stack.summary}
        </div>
        <div class="actions">
          <button class="btn-primary" id="auditBtn">🔄 Re-run Audit</button>
          <button class="btn-secondary" id="exportBtn">📄 Export Report</button>
        </div>
        <h3>Issues (\${r.issues.length})</h3>
        <div class="issues-list">\${issues || '<p class="hint">No issues found! 🎉</p>'}</div>
      \`;
    }

    function renderError(s) {
      return \`
        <div class="error-card">❌ \${s.message}</div>
        <button class="btn-primary" id="auditBtn">🔄 Try Again</button>
      \`;
    }

    function bindEvents() {
      document.getElementById('auditBtn')?.addEventListener('click', () => {
        vscode.postMessage({ type: 'fullAudit' });
      });
      document.getElementById('exportBtn')?.addEventListener('click', () => {
        vscode.postMessage({ type: 'exportReport' });
      });
      document.querySelectorAll('.view-code').forEach(btn => {
        btn.addEventListener('click', () => {
          vscode.postMessage({
            type: 'openIssue',
            payload: { file: btn.dataset.file, line: Number(btn.dataset.line) }
          });
        });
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
    body {
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-sideBar-background);
      padding: 12px;
    }
    header { margin-bottom: 16px; }
    header h1 { font-size: 16px; font-weight: 600; }
    .tagline { font-size: 11px; opacity: 0.7; margin-top: 2px; }
    .repo-info { margin-bottom: 12px; font-size: 12px; }
    .badge { font-size: 10px; padding: 2px 6px; border-radius: 4px; margin-left: 6px; }
    .badge.ok { background: #166534; color: #bbf7d0; }
    .badge.err { background: #991b1b; color: #fecaca; }
    .btn-primary {
      width: 100%; padding: 10px; border: none; border-radius: 6px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      font-size: 13px; font-weight: 600; cursor: pointer; margin-bottom: 8px;
    }
    .btn-primary:hover { background: var(--vscode-button-hoverBackground); }
    .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-secondary {
      width: 100%; padding: 8px; border: 1px solid var(--vscode-button-border, #555);
      border-radius: 6px; background: transparent;
      color: var(--vscode-foreground); font-size: 12px; cursor: pointer;
    }
    .btn-sm {
      padding: 3px 8px; font-size: 10px; border: none; border-radius: 4px;
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground); cursor: pointer; margin-top: 6px;
    }
    .hint { font-size: 11px; opacity: 0.7; margin-top: 8px; }
    .hint code { font-size: 10px; }
    .progress-card { margin-bottom: 12px; }
    .progress-label { font-size: 12px; margin-bottom: 6px; }
    .progress-bar { height: 6px; background: var(--vscode-progressBar-background, #333); border-radius: 3px; overflow: hidden; }
    .progress-fill { height: 100%; background: var(--vscode-progressBar-foreground, #007acc); transition: width 0.3s; border-radius: 3px; }
    .progress-pct { font-size: 11px; text-align: right; margin-top: 4px; opacity: 0.7; }
    .health-card { text-align: center; padding: 16px; background: var(--vscode-editor-background); border-radius: 8px; margin-bottom: 12px; }
    .health-score { font-size: 42px; font-weight: 700; color: var(--vscode-textLink-foreground); }
    .health-score span { font-size: 18px; opacity: 0.5; }
    .health-label { font-size: 10px; letter-spacing: 2px; opacity: 0.6; margin-top: 4px; }
    .scores { margin-bottom: 12px; }
    .score-row { display: flex; align-items: center; gap: 6px; font-size: 11px; margin-bottom: 3px; }
    .score-row span:first-child { width: 80px; }
    .score-bar { flex: 1; font-family: monospace; font-size: 10px; opacity: 0.8; }
    .score-row span:last-child { width: 24px; text-align: right; }
    .summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px; }
    .stat { text-align: center; padding: 8px; background: var(--vscode-editor-background); border-radius: 6px; }
    .stat span { font-size: 16px; }
    .stat strong { display: block; font-size: 18px; }
    .stat small { font-size: 10px; opacity: 0.6; }
    .stack-info { font-size: 11px; padding: 8px; background: var(--vscode-editor-background); border-radius: 6px; margin-bottom: 12px; }
    .actions { margin-bottom: 16px; display: flex; flex-direction: column; gap: 6px; }
    h3 { font-size: 13px; margin-bottom: 8px; }
    .issues-list { max-height: 400px; overflow-y: auto; }
    .issue { padding: 10px; margin-bottom: 8px; background: var(--vscode-editor-background); border-radius: 6px; border-left: 3px solid var(--vscode-textLink-foreground); }
    .issue-header { display: flex; gap: 8px; margin-bottom: 4px; }
    .sev { font-size: 10px; font-weight: 700; }
    .cat { font-size: 10px; opacity: 0.6; }
    .issue-title { font-size: 12px; font-weight: 600; margin-bottom: 2px; }
    .issue-loc { font-size: 10px; opacity: 0.6; font-family: monospace; }
    .issue-fix { font-size: 11px; margin-top: 6px; opacity: 0.8; }
    .error-card { padding: 12px; background: #991b1b33; border-radius: 6px; margin-bottom: 12px; font-size: 12px; }
    .loading { opacity: 0.5; font-size: 12px; }
  `;
}

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
