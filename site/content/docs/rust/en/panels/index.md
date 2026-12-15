---
title: Panels
navTitle: Overview
sectionTitle: Panels
description: Configure an admin panel's URL path, branding, same-origin logo, locale, time zone, navigation groups, resources, and widgets in Rust.
order: 80
---

A `Panel<U>` defines one complete admin area mounted at a URL prefix (such as `/admin`) for your application's user model `U`. Register it on `TinoleafServiceProvider::<React>::new().panel(crate::admin::panel)`.

{{snippet:panel}}

## All `Panel` builder options {#panel-options}

| Method | Default | Purpose |
| --- | --- | --- |
| `Panel::make(id)` | — | Creates a panel with slug `id` at `/{id}` (`0.1.0` supports one panel per user type `U`) |
| `.path("/admin")` | `"/{id}"` | URL prefix where the HTML shell and JSON endpoints are mounted |
| `.asset_prefix("/rust")` | `""` | Optional subpath prepended to `/vendor/tinoleaf/` URLs in the HTML shell behind a stripping reverse proxy |
| `.brand("Shop")` | `id` | Brand name shown in the sidebar header, sign-in card, and browser `<title>` |
| `.logo_url("/logo.svg")` | None (Tinoleaf leaf) | Custom logo image URL; **must** come from the same origin because the panel's CSP allows `img-src 'self' data:` only |
| `.locale(Locale::Vi)` | `Locale::Vi` | Default UI and server validation language (`Locale::Vi` or `Locale::En`) |
| `.timezone("...")` | `"Asia/Ho_Chi_Minh"` | IANA time zone used for displayed dates and passed to `WidgetContext.timezone` |
| `.access(fn)` | Required | `fn(&U) -> bool` deciding who may enter the panel (`view_panel`) |
| `.login_guard(fn)` | None (`true`) | `fn(&U) -> bool` enforcing account status rules (verified email, not locked/banned) on sign-in and every request |
| `.navigation_group("...")` | Ungrouped | Starts a titled sidebar menu group; subsequent `.resource::<R>()` calls belong to it |
| `.resource::<R>()` | — | Registers a `Resource<User = U>` in menu order |
| `.widget(..)` | — | Appends a `StatsWidget<U>`, `ChartWidget<U>`, or `TableWidget<R>` to the dashboard |
| `.global_search_placeholder("...")` | Locale default | Custom placeholder shown inside the Topbar global search bar (`⌘K`) |

## Validation messages {#validation-messages}

When a panel uses `.locale(Locale::Vi)` (the default), Tinoleaf translates default English `laravel-rust` validation messages into Vietnamese on every `422` response from panel data routes (`_records`, `_action`, and other panel data endpoints), substituting the field's declared form or action-dialog label (nested keys such as `items.0.name` use the root `items` field's label).

- With `.locale(Locale::En)`, default English framework messages stay unchanged.
- Custom rule messages set via `.message("...")` and Tinoleaf's own messages are always preserved as written.
- Sign-in and sign-out routes (`_login`, `_logout`) keep their own messages and are not rewritten.

:::cards
- navigation/global-search | Global search (⌘K) | Declare globally searchable columns on resources and customize the Topbar placeholder.
- panels/boot-checks | Boot checks | See every startup validation `Panel::check` runs before serving requests.
- production | Production | Run a panel under a subpath with `asset_prefix`, `SESSION_PATH`, and nginx.
:::
