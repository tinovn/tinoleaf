# Tinoleaf documentation site (`@tinoleaf/site`)

Static documentation site for Tinoleaf, built with Next.js 16 (App Router, `output: "export"`, `trailingSlash: false`), React 19, Tailwind CSS v4, and the shared `tino-ui` components from `renderer/src/tino-ui`.

Every page exports to plain HTML under `site/out/` and is served statically by nginx (no Node runtime on the server). Rust and Go code samples are extracted at build time from `examples/shop` and `go/examples/shop` between `// docs:start <id>` and `// docs:end` markers.

## Routes

- English (`<html lang="en">`): `/` and `/docs/<slug>`, plus `/404.html`
- Vietnamese (`<html lang="vi">`): `/vi` and `/vi/docs/<slug>`, plus `/vi/404.html`
- SEO assets: `/sitemap.xml` and `/robots.txt` (disallows `/rust/` and `/go/`, which are reverse-proxied live demos)
- `/docs`, `/vi/docs`, and `/vi/` are not exported as pages; nginx redirects them (`301`) to `/docs/installation`, `/vi/docs/installation`, and `/vi`.

## Commands

Run from the repository root (on this workspace, run heavy commands via `~/bin/rtest`):

```sh
# Install dependencies
pnpm install --frozen-lockfile

# Development server on http://127.0.0.1:3620
pnpm -C site dev

# Type-check (extracts snippets, runs next typegen and tsc)
pnpm -C site typecheck

# Static export to site/out/ and inject per-page CSP script-src hashes
pnpm -C site build

# Verify static output (CSP meta + hashes, links, fonts, Rust/Go snippets)
node site/scripts/check-build.mjs

# Preview site/out/ locally with nginx-equivalent routing and CSP headers (default port 3620)
PORT=3620 pnpm -C site preview

# Run Playwright E2E tests against site/out/ (default port 3621)
CI=1 E2E_PORT=3621 pnpm -C site e2e
```

## CSP and theme loading

- `/theme-init.js` loads synchronously in `<head>` to apply the saved `tinoleaf:theme` value before first paint without inline scripts.
- `site/scripts/csp-meta.mjs` hashes Next.js's inline RSC `<script>` blocks and prepends `<meta http-equiv="Content-Security-Policy" content="script-src 'self' 'sha256-...' ...">` as the first element of `<head>` in every exported HTML file.
- Intersected with nginx's outer `Content-Security-Policy` header (`script-src 'self' 'unsafe-inline'`), only same-origin scripts and hashed inline scripts can run.
