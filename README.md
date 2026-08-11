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
git clone https://github.com/your-org/ai-autopsy.git
cd ai-autopsy

# Install dependencies
npm install

# Build all packages
npm run build

# Start the audit API server
npm run dev:api

# In another terminal — launch the extension dev host
npm run dev:extension
```

### Usage

1. Open a project folder in VS Code/Cursor
2. Open the **AiAutopsy** sidebar (shield icon)
3. Click **🚀 Full Codebase Audit**
4. Review your **Codebase Health** report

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

### MVP (v0.1)

- [x] Monorepo scaffold
- [x] Shared types
- [x] Stack auto-detection
- [x] Audit API with pipeline
- [x] VS Code extension with sidebar
- [x] Health score report
- [ ] GitHub OAuth integration
- [ ] Test generation
- [ ] Auto-fix workflow
- [ ] GitHub PR checks

## API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/audit/start` | Start a new audit run |
| `GET` | `/audit/:id/status` | Poll audit progress |
| `GET` | `/audit/:id/report` | Get final health report |
| `GET` | `/health` | API health check |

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
