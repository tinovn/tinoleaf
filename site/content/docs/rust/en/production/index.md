---
title: Production
navTitle: Overview
sectionTitle: Production
description: Deploy a single Rust binary with embedded Tinoleaf assets, shared cache stores, trusted reverse proxies, and subpath asset_prefix routing.
order: 110
---

Because `tinoleaf-react` embeds the compiled frontend bundle (`tinoleaf.js`, `tinoleaf.css`, and self-hosted `.woff2` fonts) inside your Rust binary via `laravel::embed!("dist")`, deploying a Tinoleaf application requires no Node.js runtime or separate static CDN.

## Essential production environment settings {#environment}

| Setting | Production value | Why it matters |
| --- | --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | Enables `TrustHosts` against `APP_URL` and disables debug error output |
| `APP_URL` | `https://admin.example.com` | Sets trusted `Host` matching and `Secure` cookie defaults |
| `CACHE_STORE` | `database` or `redis` | Shares `_login` rate-limit buckets across processes (`discard` aborts boot; `memory` is per-process only) |
| `SESSION_DRIVER` | `database` or `redis` | Persists rotated admin sessions across restarts |
| `SESSION_SECURE_COOKIE` | `true` | Marks both the session cookie and `XSRF-TOKEN` as `Secure` over HTTPS |
| `DATABASE_URL` (SQLite) | `sqlite:///var/lib/app/data.sqlite?mode=rwc` | Absolute SQLite URI (three slashes before an absolute Unix path) |

## Trusted reverse proxies {#trusted-proxies}

Behind nginx or Caddy on `127.0.0.1`, configure `trust_proxies` in `src/app.rs` so rate limiting (`5/15m` per email + IP and `20/15m` per IP) reads real client addresses from `X-Forwarded-For` and scheme from `X-Forwarded-Proto` while stripping forged headers from untrusted peers:

```rust file="src/app.rs" check="TinoleafServiceProvider"
middleware.trust_proxies(["127.0.0.1"]);
```

## Serving a panel under a subpath (`asset_prefix`) {#subpath}

When an application is reverse-proxied under a subpath (such as `/rust/admin` on a shared domain), configure both `.path(..)` and `.asset_prefix(..)` on `Panel`:

```rust file="src/admin/mod.rs" check="Panel,path,asset_prefix"
Panel::make("admin")
    .path("/rust/admin")
    .asset_prefix("/rust")
```

1. The HTML shell emits root-relative asset URLs `/rust/vendor/tinoleaf/tinoleaf.{css,js}?id=<hash>`, satisfying `'self'` CSP on the shared origin.
2. nginx forwards `/rust/admin/...` unchanged to your upstream binary and strips `/rust` on `/rust/vendor/` -> `/vendor/`, where your app serves `/vendor/tinoleaf/`.
3. Isolate cookies per subpath with `SESSION_PATH=/rust` and a distinct `SESSION_COOKIE` name so sibling apps on the same domain never overwrite each other's session or `XSRF-TOKEN` cookies.

:::cards
- panels/boot-checks | Boot checks | Review startup cache, database, and `asset_prefix` checks.
- access/security-headers-and-csrf | Security headers and CSRF | Verify CSP and cookie security requirements.
:::
