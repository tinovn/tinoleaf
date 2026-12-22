---
title: Users and access
navTitle: Overview
sectionTitle: Users and access
description: Gate panel entry with Access and LoginGuard, enforce deny-by-default auth.Ability policies, and protect admin sessions on every Go request.
order: 90
---

Tinoleaf for Go enforces defense-in-depth across three layers: panel entry gates (`Access` and `LoginGuard`), five required `auth.Ability[U]` policies per resource, and strict security headers on every response under the panel path.

## Entering the panel (`Access` and `LoginGuard`) {#entering}

{{go-snippet:admin-policy}}

- **`Access(auth.Ability[U])`:** required on every panel; decides which users may enter the admin area.
- **`LoginGuard(func(*U) bool)`:** enforces account health checks (email verified, not locked, banned, or suspended). `tinoleaf:install` parses `models/user.go` to derive safe `LoginGuard` checks automatically—including refusing accounts with two-factor fields populated because Tinoleaf does not read the app's own two-step fields; Tinoleaf's two-step sign-in keeps its own table and is turned on from the profile page.
- **Checked on every request:** Tinoleaf evaluates both `Access` and `LoginGuard` on every authenticated request, not only during sign-in. Locking an account immediately blocks its active sessions and remember-me cookies with `403`.

## Resource policies {#resource-policies}

Once inside the panel, every action on a resource goes through its five required `auth.Ability[U]` policies (`CanViewAny`, `CanView`, `CanCreate`, `CanUpdate`, `CanDelete`) and `Query(ctx, user)` row scoping:

{{go-snippet:product-policy}}

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | Built-in `_login` flow, three-tier atomic `rate.Attempt` limits, uniform `422` errors, and `make:tinoleaf-user`.
- access/security-headers-and-csrf | Security headers and CSRF | `'self'`-only CSP, framing protection, encrypted `XSRF-TOKEN` handling, and user-switch checks.
- access/profile-and-two-factor | Profile and two-step sign-in | Password change, authenticator app codes, recovery codes, the sessions list and the staff area frame.
- access/password-reset | Forgot password | A one-time reset link by email that never tells which emails have an account, with rate limits.
- resources/authorization | Authorization | Detailed breakdown of the five resource abilities and `_can` row flags.
:::
