# Changelog

All notable changes to AiAutopsy are documented here.

## [0.2.0] - 2026-08-17

### Added
- **One-click Full Codebase Audit** — 8-module pipeline (bugs, security, tests, deps, architecture, quality, performance)
- **Security Audit** — dedicated fast scan for secrets, OWASP issues, and dependency CVEs
- **VS Code / Cursor extension** with sidebar UI, health dashboard, and issue filters
- **Auto-fix engine** — generate fix per issue + Fix All Safe Issues with git branch
- **Test generation** — auto-create tests for uncovered exported functions
- **GitHub integration** — OAuth, repo listing, PR creation with audit summary
- **Audit history** — persistent score trends across runs
- **GitHub Actions CI** — audit on every push/PR
- CLI tools: `npm run test:audit`, `npm run test:security`

### Packages
- `@ai-autopsy/shared` — shared types and schemas
- `@ai-autopsy/api` — audit API server and orchestrator
- `ai-autopsy` — VS Code extension (`.vsix`)

## [0.1.0] - 2026-08-11

### Added
- Initial monorepo scaffold
- Stack auto-detection
- Basic audit pipeline and health score report

[0.2.0]: https://github.com/Infeon-co/AiAutopsy/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Infeon-co/AiAutopsy/releases/tag/v0.1.0
