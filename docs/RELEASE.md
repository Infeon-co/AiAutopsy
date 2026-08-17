# Releasing AiAutopsy

## Automated release (recommended)

Push a version tag — GitHub Actions builds and publishes everything:

```bash
git tag v0.2.0
git push origin v0.2.0
```

The [Release workflow](.github/workflows/release.yml) will:
1. Build all packages
2. Package the VS Code extension (`.vsix`)
3. Pack npm tarballs for `@ai-autopsy/api` and `@ai-autopsy/shared`
4. Create a GitHub Release with all assets attached

## Manual release

```bash
npm install
npm run build
npm run package:extension

# Install extension locally
code --install-extension packages/extension/ai-autopsy-0.2.0.vsix
```

## Release assets

| Asset | Description |
|-------|-------------|
| `ai-autopsy-0.2.0.vsix` | VS Code / Cursor extension |
| `ai-autopsy-api-0.2.0.tgz` | API server npm package |
| `ai-autopsy-shared-0.2.0.tgz` | Shared types npm package |
| `CHANGELOG.md` | Release notes |

## Install extension from release

1. Go to [GitHub Releases](https://github.com/Infeon-co/AiAutopsy/releases)
2. Download `ai-autopsy-0.2.0.vsix`
3. In VS Code/Cursor: **Extensions → ... → Install from VSIX**

## Run after install

```bash
# Terminal 1 — API server
npm run dev:api

# Terminal 2 — test
npm run test:audit
npm run test:security
```
