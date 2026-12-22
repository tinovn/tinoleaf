---
title: Sign-in and rate limits
navTitle: Sign-in and rate limits
description: Understand Tinoleaf's built-in Rust sign-in flow, three-tier atomic rate limits, uniform 422 responses, session rotation, and make:tinoleaf-user.
order: 91
---

Tinoleaf ships its own sign-in screen (drawn directly from `data-boot` without opening `_schema` to guests) backed by `POST {path}/_login` and `POST {path}/_logout`.

## Exact `_login` execution order {#login-order}

`POST {path}/_login` processes credentials in six strict steps:

1. **Trim email:** leading and trailing whitespace is trimmed; user lookup preserves the typed case while rate-limit keys lowercase the email. (Missing email or password returns field-level `422` without consuming an attempt.)
2. **Three atomic rate limits before password hashing:** Tinoleaf acquires attempts atomically via `laravel::rate_limit::attempt` **before** running password verification so parallel requests cannot bypass limits:
   - **Per IP:** `20` attempts per `15` minutes (IPv6 grouped by `/64` prefix).
   - **Per email + IP:** `5` attempts per `15` minutes—matching Laravel's starter kits so an attacker elsewhere who knows an admin's email cannot easily lock that admin out from their own IP.
   - **Per email across all IPs:** `50` attempts per `60` minutes to bound distributed credential stuffing.
   Exceeding any bucket returns `429` with `Retry-After` without checking the password.
3. **Stateless password verification:** checks credentials with `Auth::validate` without opening or mutating a session.
4. **Panel gates:** evaluates `access(user)` and `login_guard(user)`.
5. **Uniform `422` on any failure:** wrong email, wrong password, or denied `access`/`login_guard` all return the exact same `422` message without calling `logout()`—so an existing storefront customer session in the same browser is never logged out by mistake.
6. **Session rotation on success:** rotates the session ID, sets the remember cookie only when `remember: true` was requested, clears the two email-keyed rate-limit buckets, and answers `204`.

> [!WARNING]
> Rate-limit counters live in your application's default cache store. Configure `trust_proxies` behind a reverse proxy so every visitor does not share `127.0.0.1`, and use a shared cache store (`database` or `redis`) when running multiple application processes.

## Creating administrators with `make:tinoleaf-user` {#make-user}

When `User` matches the starter model, `tinoleaf:install` generates `src/console/make_tinoleaf_user.rs`:

```sh
cargo run -- make:tinoleaf-user
```

The command trims the email, requires `@`, enforces a minimum password length of 12 characters, sets `is_admin: true` and `email_verified_at: laravel::now()`, and hashes the password via your model.

:::cards
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- access/security-headers-and-csrf | Security headers and CSRF | Inspect the CSP, framing headers, and CSRF rules protecting panel sessions.
- production | Production | Configure `trust_proxies` and shared `CACHE_STORE` in production.
:::
