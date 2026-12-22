---
title: Sign-in and rate limits
navTitle: Sign-in & rate limits
description: Built-in PHP sign-in execution order, three RateLimiter buckets checked before password hashing, uniform 422 errors, session rotation, and make:tinoleaf-user.
order: 91
---

Tinoleaf ships a built-in sign-in screen rendered directly from `data-boot` in the HTML shell (never exposing `_schema` to guests), wired to `POST {path}/_login` and `POST {path}/_logout`.

## Six steps of `POST {path}/_login` {#login-order}

1. **Trim email:** trims surrounding whitespace; rate-limit keys normalize the account via NFKD (accent- and width-folded) lowercase. Missing email or password returns field-level `422` without consuming an attempt.
2. **Consume three `RateLimiter` buckets before checking the password:**
   - **Per IP:** `20` attempts / `15` minutes (IPv6 grouped by `/64`).
   - **Per account + IP:** `5` attempts / `15` minutes — prevents an outsider who knows an admin email from locking out the admin on another IP.
   - **Per account across all IPs:** `50` attempts / `60` minutes.
   Exceeding any bucket immediately returns `429` with `Retry-After` without running password verification.
3. **Validate password without opening a session:** verifies credentials via `Auth::guard($guard)->validate(...)`.
4. **Check panel gate:** runs `access(...)` and `loginGuard(...)` (when set).
5. **Uniform `422` on every denial:** wrong email, wrong password, or failing `access`/`loginGuard` all return the same `422` message without disturbing an existing storefront session.
6. **Rotate session ID on success:** signs in through the guard, calls `$request->session()->regenerate()`, clears the two email-keyed buckets, and returns `204` (or `200 {"two_factor_required": true}` when 2FA is enabled).

> [!WARNING]
> Rate-limit counters use Laravel's default cache store (`CACHE_STORE`). Behind a reverse proxy, configure `trustProxies` in `bootstrap/app.php` so requests do not share `127.0.0.1`, and use a shared store (`database` or `redis`) across PHP-FPM workers.

## Create an admin user with `make:tinoleaf-user` {#create-admin}

```sh
php artisan make:tinoleaf-user
```

Prompts interactively for name, valid email, and a password of at least 12 characters, hashes it with `Hash::make()`, sets `is_admin = true` and `email_verified_at = now()`, and inserts the user.

:::cards
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- access/security-headers-and-csrf | Security headers and CSRF | CSP, anti-framing headers, and Laravel CSRF cookies.
- production | Production deployment | Configuring `trustProxies` and shared `CACHE_STORE` for PHP-FPM.
:::
