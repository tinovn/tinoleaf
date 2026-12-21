---
title: Production deployment
navTitle: Overview
sectionTitle: Production deployment
description: Deploy Laravel 13 applications using Tinoleaf PHP on PHP-FPM or FrankenPHP with shared cache, TrustProxies, upload pruning, and subpath assetPrefix.
order: 110
---

`tinovn/tinoleaf` ships the prebuilt React renderer bundle (`php/dist/`) served at `/vendor/tinoleaf/{file}`, so production servers do **not** need Node.js or Vite to serve the admin interface.

## Core production environment variables {#env-vars}

| Variable | Recommended value | Security & operations note |
| --- | --- | --- |
| `APP_ENV` / `APP_DEBUG` | `production` / `false` | Disables debug stack traces and enables Laravel production caches |
| `APP_URL` | `https://admin.example.com` | Defines trusted origin and canonical HTTPS URLs |
| `CACHE_STORE` | `redis` or `database` | Shares `_login` and 2FA `RateLimiter` counters across PHP-FPM workers (`null` fails boot; use `redis` when calling `Tinoleaf::verifyTotp()` inside transactions) |
| `SESSION_DRIVER` | `database` or `redis` | Persists rotated admin sessions across restarts (`database` is required for `Profile::sessions()`) |
| `SESSION_SECURE_COOKIE` | `true` | Marks session and `XSRF-TOKEN` cookies `Secure` |

## Pre-deploy checks and caching {#optimize}

```sh
php artisan tinoleaf:check
php artisan config:cache
php artisan route:cache
php artisan view:cache
```

Run `php artisan tinoleaf:check` in CI/CD to catch column renames after migrations. When using `FileUpload`, schedule `php artisan tinoleaf:prune-uploads` hourly in `routes/console.php` to clean abandoned staged uploads.

## Trusted reverse proxies (`trustProxies`) {#trust-proxies}

Behind nginx, Caddy, or a load balancer on `127.0.0.1`, configure `trustProxies` in `bootstrap/app.php` so rate limiters and `RequestContext::$ip` read the real client IP from `X-Forwarded-For` and `X-Forwarded-Proto`:

```php file="bootstrap/app.php" check="Panel"
->withMiddleware(function (Middleware $middleware): void {
    $middleware->trustProxies(at: ['127.0.0.1']);
})
```

## Subpath mounting (`assetPrefix`) {#subpath}

When mounting an app under a shared-domain subpath (for example `/portal/admin`), set both `->path(...)` and `->assetPrefix(...)` in your `PanelProvider`:

```php file="app/Providers/AdminPanelProvider.php" check="Panel"
$panel
    ->id('admin')
    ->path('/portal/admin')
    ->assetPrefix('/portal');
```

1. The HTML shell emits root-relative `/portal/vendor/tinoleaf/tinoleaf.{css,js}?id=<hash>`, staying same-origin under CSP `'self'`.
2. In nginx, forward `/portal/admin/...` to PHP-FPM / FrankenPHP and rewrite `/portal/vendor/` -> `/vendor/`.
3. Isolate cookies per subpath with `SESSION_PATH=/portal` and a distinct `SESSION_COOKIE` so sibling apps on the same domain never overwrite each other's session or `XSRF-TOKEN`.

:::cards
- panels/boot-checks | Boot checks | Review `Panel::check()` and `php artisan tinoleaf:check`.
- access/security-headers-and-csrf | Security headers and CSRF | CSP and cookie security requirements.
:::
