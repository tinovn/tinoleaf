---
title: Users and access
navTitle: Overview
sectionTitle: Users and access
description: Gate panel entry with access and login_guard, enforce deny-by-default resource policies, and protect admin sessions on every Rust request.
order: 90
---

Tinoleaf enforces defense-in-depth across three layers: panel entry gates (`access` and `login_guard`), five required permissions per resource, and strict security headers on every response under the panel path.

## Entering the panel (`access` and `login_guard`) {#entering}

{{snippet:admin-policy}}

- **`access(fn(&U) -> bool)`:** required on every panel; decides which users are administrators (`view_panel`).
- **`login_guard(fn(&U) -> bool)`:** enforces your application's account health checks (email verified, not locked, banned, or suspended). `tinoleaf:install` inspects `src/models/user.rs` with `syn` to derive safe `login_guard` rules automatically—including rejecting accounts with two-factor columns enabled (`two_factor_secret` or `two_factor_confirmed_at`) because Tinoleaf does not read the app's own two-step columns; Tinoleaf's two-step sign-in keeps its own table and is turned on from the profile page.
- **Checked on every request:** `PanelAccess` runs both `access` and `login_guard` on every authenticated API and schema request, not only during sign-in. Locking or revoking an admin's flag immediately shuts down open sessions and remember-me cookies with `403`.

## Resource policies {#resource-policies}

Once inside the panel, every action on a resource goes through its five required permissions (`can_view_any`, `can_view`, `can_create`, `can_update`, `can_delete`) and `query(user)` row scoping:

{{snippet:product-policy}}

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | Built-in `_login` flow, three-tier atomic rate limiting, uniform `422` errors, and `make:tinoleaf-user`.
- access/security-headers-and-csrf | Security headers and CSRF | `'self'`-only CSP, framing protection, CSRF cookie handling, and user-switch checks.
- access/profile-and-two-factor | Profile and two-step sign-in | Password change, authenticator app codes, recovery codes, the sessions list and the staff area frame.
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- resources/authorization | Authorization | Detailed breakdown of the five resource permissions and `_can` row flags.
:::
