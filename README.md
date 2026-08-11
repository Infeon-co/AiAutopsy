# AiAutopsy

**One-click AI audit for your entire codebase.**

Push your code. We find what's wrong.

AiAutopsy is a developer tool that orchestrates a full codebase audit from a single button — no configuration required. It detects your stack, runs existing tests, scans for security issues, analyzes dependencies, and produces a health report with actionable fixes.

```
Repository → Understand → Plan → Inspect → Test → Analyze → Report
```

## Features

| Module | What it checks |
|--------|----------------|
| 🧠 **Codebase Understanding** | Project structure, architecture map, stack detection |
| 🐛 **Bug Detection** | Null errors, async issues, logic errors, dead code |
| 🧪 **Automatic Testing** | Runs existing tests, generates tests for uncovered code |
| 🔐 **Security** | Hardcoded secrets, SQL injection, XSS, auth issues |
| 📦 **Dependencies** | Outdated packages, CVEs, unused deps |
| 🏗️ **Architecture** | Layer violations, coupling, design smells |
| 📊 **Code Quality** | Complexity, duplication, maintainability score |
| ⚡ **Performance** | N+1 queries, bundle size, unnecessary renders |

## Quick Start

### Prerequisites

- Node.js 20+
- npm 10+
- VS Code or Cursor

### Install & Run

```bash
# Clone the repository
git clone https://github.com/Infeon-co/AiAutopsy.git
cd AiAutopsy

# Install dependencies
npm install

# Build all packages
npm run build

# Terminal 1 — Start the audit API server
npm run dev:api

# Terminal 2 — Quick CLI test (API must be running)
npm run test:audit

# Terminal 2 (alternative) — Launch the VS Code extension dev host
# Press F5 in VS Code/Cursor, or:
npm run dev:extension
```

### Usage

1. Open a project folder in VS Code/Cursor
2. Open the **AiAutopsy** sidebar (shield icon)
3. Click **🔗 Connect GitHub** (optional, for PR workflow)
4. Click **🚀 Full Codebase Audit**
5. Review your **Codebase Health** report
6. Click **🔧 Fix All Safe Issues** or **📤 Create GitHub PR**

### Full Workflow

```
Install Extension → Connect GitHub → Full Audit → Review Report
       ↓                                      ↓
  Auto-detect stack                    Fix safe issues
       ↓                                      ↓
  Run 8 audit modules                  Re-run tests
       ↓                                      ↓
  Health score + history               Create PR on GitHub
```

## Project Structure

```
AiAutopsy/
├── packages/
│   ├── shared/       # Shared types, schemas, constants
│   ├── api/          # Audit API server + pipeline orchestrator
│   └── extension/    # VS Code / Cursor extension
├── docs/             # User stories & architecture docs
└── docker/           # Sandbox images for test execution
```

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│  VS Code Plugin │────▶│   Audit API     │────▶│  Audit Pipeline │
│  (thin client)  │     │  (orchestrator) │     │  (8 agents)     │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                                │
                    ┌───────────┼───────────┐
                    ▼           ▼           ▼
              Stack Detect   Scanners    Health Score
              Test Runner    AI Review   Report Gen
```

## User Stories

See [docs/USER_STORIES.md](./docs/USER_STORIES.md) for the full product backlog.

### v0.2 (Complete)

- [x] GitHub OAuth via VS Code authentication
- [x] Audit history with score trends
- [x] Automatic test generation
- [x] Fix single issue / Fix all safe issues
- [x] GitHub PR creation with audit summary
- [x] GitHub Actions CI workflow
- [x] Issue filtering by severity and category
- [x] Push webhook endpoint

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/health` | API health check |
| `POST` | `/audit/start` | Start a new audit run |
| `GET` | `/audit/:id/status` | Poll audit progress |
| `GET` | `/audit/:id/report` | Get final health report |
| `GET` | `/audit/history` | Audit history (optional `?repo=name`) |
| `GET` | `/audit/history/trends` | Score trends (`?repo=name`) |
| `POST` | `/audit/:id/fix/:issueId/preview` | Preview fix for issue |
| `POST` | `/audit/:id/fix/:issueId` | Apply fix for issue |
| `POST` | `/audit/:id/fix-all-safe` | Batch fix safe issues + retest |
| `POST` | `/github/user` | Validate token, get user |
| `POST` | `/github/repos` | List user repositories |
| `POST` | `/github/create-pr` | Create PR with fixes |
| `POST` | `/webhook/github` | Push webhook → auto audit |

## Development

```bash
# Run all packages in watch mode
npm run dev

# Build everything
npm run build

# Package extension as .vsix
npm run package:extension
```

### Branch Workflow

Each user story is developed on its own feature branch and merged to `main`:

```
main
 ├── feat/initial-setup
 ├── feat/shared-types
 ├── feat/audit-api
 ├── feat/vscode-extension
 ├── feat/stack-detection
 └── feat/health-report
```

## License

MIT

---

<p align="center">
  <strong>AiAutopsy</strong> — Push your code. We find what's wrong.
</p>
