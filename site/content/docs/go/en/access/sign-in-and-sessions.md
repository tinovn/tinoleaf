---
title: Sign-in and rate limits
navTitle: Sign-in and rate limits
description: Understand Tinoleaf's built-in Go sign-in flow, three-tier atomic rate.Attempt limits, uniform 422 responses, session rotation, and make:tinoleaf-user.
order: 91
---

Tinoleaf serves its own sign-in screen (rendered from `data-boot` without exposing `_schema` to guests) backed by `POST {path}/_login` and `POST {path}/_logout`.

## Exact `_login` execution order {#login-order}

`POST {path}/_login` processes credentials in six strict steps:

1. **Trim email:** leading and trailing whitespace is trimmed; user lookup preserves the typed case while rate-limit keys lowercase the email. (Missing email or password returns field-level `422` without consuming an attempt.)
2. **Three atomic rate limits before password hashing:** Tinoleaf acquires attempts atomically via `go.laravel.com/rate` (`rate.Attempt`) **before** verifying the password:
   - **Per IP:** `20` attempts per `15` minutes (IPv6 grouped by `/64` prefix).
   - **Per email + IP:** `5` attempts per `15` minutes—so someone elsewhere who knows an admin's email cannot lock that admin out from their own IP.
   - **Per email across all IPs:** `50` attempts per `60` minutes.
   Exceeding any bucket returns `429` with `Retry-After` without checking the password.
3. **Stateless password verification:** calls `auth.Validate` without opening a session.
4. **Panel gates:** evaluates `Access` (any internal error is reported and converted into the same `422`) and `LoginGuard`.
5. **Uniform `422` on any failure:** wrong email, wrong password, or denied `Access`/`LoginGuard` all return the exact same `422` payload without logging out an existing storefront session in the same browser.
6. **Session rotation on success:** calls `auth.Login(r, user, remember)` (rotating the session ID and setting `remember_web` only when requested), resets the two email-keyed rate-limit buckets, and answers `204`.

> [!WARNING]
> Rate-limit counters use your application's default cache store (`config.Cache.Store`). Configure `m.Proxies` behind a reverse proxy so visitors do not share `127.0.0.1`, and use a shared cache store (`database` or `redis`) when running multiple processes.

## Creating administrators with `make:tinoleaf-user` {#make-user}

When `models.User` matches the starter model, `tinoleaf:install` generates `commands/make_tinoleaf_user.go`:

```sh
go run . make:tinoleaf-user
```

The command trims the email, requires `@`, enforces at least 12 Unicode characters (`utf8.RuneCountInString`) for the password, hashes it with `hash.Make`, sets `IsAdmin: true` and `EmailVerifiedAt`, and creates the user.

:::cards
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- access/security-headers-and-csrf | Security headers and CSRF | Inspect the CSP, framing headers, and encrypted CSRF cookie handling.
- production | Production | Configure `m.Proxies` and shared `CACHE_STORE` in production.
:::
