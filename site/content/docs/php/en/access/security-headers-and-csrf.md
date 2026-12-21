---
title: Security headers and CSRF
navTitle: Security headers & CSRF
description: Content Security Policy, anti-framing headers, Laravel 13 encrypted XSRF-TOKEN cookies, and pre-write account-switch checks in Tinoleaf PHP.
order: 92
---

Tinoleaf attaches security-header middleware to every route under `{path}` — including framework-generated errors (`401`, `403` CSRF, `404`, `405`, `422`, `429`).

## Headers on every panel response {#headers}

```txt
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```

- **No inline scripts or third-party assets:** the HTML shell emits zero inline `<script>` or `<style>` tags; `->logo(...)` and `LoginHero` images must be same-origin (`'self'`).
- **Clean JSON responses:** `_schema`, `_rows`, `_records`, `_action`, `_relations`, `_widgets`, and `_notifications` always emit JSON even if the rest of the Laravel app uses Inertia or Livewire.

## Laravel 13 CSRF cookie handling {#csrf}

Laravel 13's `ValidateCsrfToken` middleware encrypts the `XSRF-TOKEN` cookie and decrypts the `X-XSRF-TOKEN` header automatically:

1. On every `POST`, `PATCH`, and `DELETE`, the renderer copies the URL-decoded `XSRF-TOKEN` cookie into `X-XSRF-TOKEN` with `credentials: "same-origin"`.
2. On a CSRF mismatch (`403` / normalized `419` with `X-CSRF-Error: token-mismatch`), the renderer calls `GET {path}/_me` to refresh the cookie and never automatically replays a write request.

## Pre-write account-switch check {#account-switch}

Before every `POST`, `PATCH`, or `DELETE` (except `_login` and `_logout`), the renderer checks `GET {path}/_me`. If another browser tab switched accounts, the write is aborted and the page reloads.

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | Session rotation and the three `RateLimiter` buckets protecting `_login`.
- reference/http-contract | Schema v1 and HTTP contract | Full HTTP specification for all endpoints and status codes.
:::
