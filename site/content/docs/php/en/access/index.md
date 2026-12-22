---
title: Users and access
navTitle: Overview
sectionTitle: Users and access
description: Gate panel entry with Panel::access and loginGuard, enforce deny-by-default Laravel Policies, and protect every admin request in PHP.
order: 90
---

Tinoleaf PHP protects your admin panel in three layers: the panel gate (`access` and `loginGuard`), deny-by-default Laravel Policies on every `Resource`, and strict security headers attached to every response under the panel path.

## Panel gate (`access` and `loginGuard`) {#panel-gate}

{{php-snippet:admin-policy}}

- **`->access(Closure|array $callback)`:** required on every `Panel` (missing fails `boot()`); decides who may enter the panel.
- **`->loginGuard(Closure|array $callback)`:** optional account-health check (verified email, not locked, banned, or suspended).
- **Enforced on every request:** `PanelAccess` evaluates both `access` and `loginGuard` on `_login`, `_login/2fa`, and **every** authenticated request. Locking an account immediately terminates open sessions and remember cookies with `403`.

## Per-resource Laravel Policies {#resource-policies}

Once inside the panel, every read and write checks the resource's five required Policy methods (`viewAny`, `view`, `create`, `update`, `delete`) alongside `Resource::query($user)`:

{{php-snippet:product-policy}}

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | Built-in `_login` flow, three `RateLimiter` buckets, uniform `422` errors, and `make:tinoleaf-user`.
- access/security-headers-and-csrf | Security headers and CSRF | `'self'`-only CSP, frame protection, Laravel encrypted `XSRF-TOKEN`, and account-switch checks.
- access/profile-and-two-factor | Profile and two-factor auth | Password changes, TOTP 2FA, recovery codes, sessions, and staff area framing.
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- resources/authorization | Resource authorization | Five required Policy methods, soft-delete methods, and per-row `_can` flags.
:::
