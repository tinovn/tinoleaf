---
title: Security headers and CSRF
navTitle: Security headers and CSRF
description: Inspect the Content Security Policy, framing headers, encrypted XSRF-TOKEN cookie handling, and user-switch write guards in Go.
order: 92
---

Tinoleaf prepends its security headers middleware to both `m.Web` and `m.Global` (filtered to `{path}`) and registers panel routes with `.Without(inertia.Middleware{}).JSON()`. Every HTML shell, JSON response, and framework error (`401`, `403` CSRF, `404`, `405`, `422`, `429`) under `{path}` carries full security headers.

## Headers sent on every panel response {#headers}

```txt
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```

- **No inline scripts or external origins:** the HTML boot shell contains zero inline `<script>` or `<style>` blocks, and any custom `.Logo(..)` URL must come from the same origin (`'self'`).
- **Inertia middleware bypassed cleanly:** `.Without(inertia.Middleware{}).JSON()` ensures panel JSON responses and validation errors never trigger Inertia redirects or HTML error pages.

## Encrypted CSRF cookie handling {#csrf}

Laravel Go's `EncryptCookies` encrypts the `XSRF-TOKEN` cookie, and `ValidateCSRFToken` decrypts and checks `X-XSRF-TOKEN`:

1. On `POST`, `PATCH`, and `DELETE`, the embedded renderer copies the URL-decoded `XSRF-TOKEN` cookie value unchanged into `X-XSRF-TOKEN` with `credentials: "same-origin"`.
2. On a `403` with `X-CSRF-Error: token-mismatch`, the renderer refreshes the token via `GET {path}/_me` and retries read initialization once—writes are never automatically re-sent.

## Pre-write user verification {#pre-write-me}

Because browsers send `Sec-Fetch-Site: same-origin` on same-origin `fetch` calls, the renderer calls `GET {path}/_me` before every `POST`, `PATCH`, or `DELETE` (except `_login` and `_logout`). If another tab signed into a different account, the renderer aborts the write and reloads the page.

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | See how sessions rotate and rate limits protect `_login`.
- reference/http-contract | Schema v1 and HTTP contract | Full HTTP specification for every panel endpoint and status code.
:::
