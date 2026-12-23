---
title: Security headers and CSRF
navTitle: Security headers and CSRF
description: Inspect the Content Security Policy, framing headers, CSRF token flow, and user-switch write guards applied to every Rust panel response.
order: 92
---

Tinoleaf prepends its `SecurityHeaders` middleware both to the `web` middleware group and globally (filtered to `{path}`), guaranteeing that every HTML shell, JSON payload, and framework error response (`401`, `403` CSRF, `404`, `405`, `422`, `429`) under `{path}` carries full security headers.

## Headers sent on every panel response {#headers}

```txt
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Cache-Control: no-store
```

- **No inline scripts or external origins:** the HTML boot shell contains zero inline `<script>` or `<style>` blocks, and any custom `.logo_url(..)` must be served from the same origin (`'self'`).
- **Routes outside `{path}` remain untouched:** your storefront or public API routes keep your application's own headers.

## Allowing more sources {#content-sources}

Your own [React components](/docs/rust/0.x/panels/custom-pages#app-blocks) may need a WebSocket, a PDF in a frame, or an image from another site. Add those sources with `Panel::content_sources` (Rust version, since `0.4`):

```rust check="Panel,ContentSources,content_sources,connect,media,img,worker,frame,new"
Panel::make("admin").content_sources(
    ContentSources::new()
        .connect("wss://chat.example.com")
        .media("blob:")
        .img("https:")
        .worker("blob:")
        .frame("blob: https://pay.example.com"),
)
```

- **Only these five directives can grow:** `connect-src`, `media-src`, `img-src`, `worker-src`, and `frame-src`. Nothing loosens `script-src`, `style-src`, or `frame-ancestors`.
- **The panel's own origin always stays allowed**, so you only list what you add. Each method takes several sources separated by spaces.
- **Accepted values:** `'self'`, a scheme such as `blob:`, or a host with an optional scheme, port, and path. Anything else stops the app at startup, including `;`, `'unsafe-inline'`, and `self` without its quotes.
- **Uploaded files keep their own stricter `sandbox` policy.**

## CSRF protection and automatic read retry {#csrf}

Panel routes use `laravel-rust`'s standard `PreventRequestForgery` middleware unchanged:

1. On `POST`, `PATCH`, and `DELETE`, the embedded renderer reads the `XSRF-TOKEN` cookie and sends it decoded in the `X-XSRF-TOKEN` header alongside `credentials: "same-origin"`.
2. If a token mismatch occurs (`403` with `X-CSRF-Error: token-mismatch`), the renderer calls `GET {path}/_me` to refresh the cookie and retries read initialization once—writes are never automatically re-sent without user action.

## Pre-write user verification {#pre-write-me}

Modern browsers send `Sec-Fetch-Site: same-origin` on same-origin `fetch` calls, which framework CSRF middleware permits even if another tab signed into a different account. To prevent cross-tab confused-deputy writes, the renderer calls `GET {path}/_me` immediately before every `POST`, `PATCH`, or `DELETE` (except `_login` and `_logout`). If `Me.id` changed since the page opened, the renderer aborts the write and reloads the page.

:::cards
- access/sign-in-and-sessions | Sign-in and rate limits | See how sessions rotate and rate limits protect `_login`.
- reference/http-contract | Schema v1 and HTTP contract | Full HTTP specification for every panel endpoint and status code.
:::
