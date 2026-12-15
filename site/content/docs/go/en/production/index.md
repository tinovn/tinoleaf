---
title: Production
navTitle: Overview
sectionTitle: Production
description: Deploy a static CGO_ENABLED=0 Go binary with embedded Tinoleaf assets, shared cache stores, trusted reverse proxies, and subpath AssetPrefix routing.
order: 110
---

Because `github.com/tinovn/tinoleaf/go` embeds the prebuilt frontend bundle (`go/dist`) via `//go:embed dist` and `modernc.org/sqlite` is pure Go, you can compile your entire application and admin panel into a single static `CGO_ENABLED=0` binary (`./app serve`) with zero Node.js runtime on servers.

## Essential production environment settings {#environment}

| Setting | Production value | Why it matters |
| --- | --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | Enables `TrustHosts` against `APP_URL` and disables debug output |
| `APP_URL` | `https://admin.example.com` | Defines trusted `Host` matching and HTTPS URL generation |
| `CACHE_STORE` | `database` or `redis` | Shares `_login` `rate.Attempt` counters across processes (`discard` aborts boot; `memory` is per-process only) |
| `SESSION_DRIVER` | `database` or `redis` | Persists rotated admin sessions across restarts |
| `SESSION_SECURE_COOKIE` | `true` | Marks both the session cookie and encrypted `XSRF-TOKEN` as `Secure` over HTTPS |
| `DATABASE_URL` (SQLite) | `sqlite:/var/lib/app/data.sqlite` | Go SQLite DSN (`sqlite:` followed directly by the filesystem path) |

## Trusted reverse proxies {#trusted-proxies}

Behind nginx or Caddy on `127.0.0.1`, set `m.Proxies` in `bootstrap/app.go` so login rate limiting reads real client addresses from `X-Forwarded-For` and scheme from `X-Forwarded-Proto` while stripping forged headers from untrusted connections:

```go file="bootstrap/app.go" check="New"
m.Proxies = []string{"127.0.0.1"}
```

## Serving a panel under a subpath (`AssetPrefix`) {#subpath}

When an application runs under a subpath on a shared domain (such as `/go/admin`), configure both `.Path(..)` and `.AssetPrefix(..)` on `NewPanel`:

```go file="admin/panel.go" check="NewPanel,Path,AssetPrefix"
tinoleaf.NewPanel[models.User]("admin").
	Path("/go/admin").
	AssetPrefix("/go")
```

1. The HTML shell emits root-relative asset URLs `/go/vendor/tinoleaf/tinoleaf.{css,js}?id=<hash>`, satisfying `'self'` CSP on the shared origin.
2. nginx forwards `/go/admin/...` unchanged to your Go binary (`./app serve`) and strips `/go` on `/go/vendor/` -> `/vendor/`.
3. Isolate cookies per subpath with `SESSION_PATH=/go` and a distinct `SESSION_COOKIE` name so sibling apps on the same domain never overwrite each other's session or `XSRF-TOKEN` cookies.

:::cards
- panels/boot-checks | Boot checks | Review startup cache, database, and `AssetPrefix` checks.
- access/security-headers-and-csrf | Security headers and CSRF | Verify CSP and encrypted cookie security rules.
:::
