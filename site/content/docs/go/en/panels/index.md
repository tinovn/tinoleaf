---
title: Panels
navTitle: Overview
sectionTitle: Panels
description: Configure an admin panel's URL path, branding, same-origin logo, locale, time zone, navigation groups, resources, and widgets in Go.
order: 80
---

A `*tinoleaf.Panel[U]` defines one complete admin area mounted at a URL prefix (such as `/admin`) for your application's user struct `U`. Build it with `tinoleaf.NewPanel[U]` and install it via `tinoleaf.New(panel)` in `laravel.Options.Packages`.

{{go-snippet:panel}}

## All `Panel` builder methods {#panel-options}

| Method | Default | Purpose |
| --- | --- | --- |
| `NewPanel[U](id)` | — | Creates a panel with slug `id` at `/{id}` |
| `.Path("/admin")` | `"/" + id` | URL prefix where the HTML shell and JSON endpoints are mounted |
| `.AssetPrefix("/go")` | `""` | Optional subpath prepended to `/vendor/tinoleaf/` URLs in the HTML shell behind a stripping reverse proxy |
| `.Brand("Shop")` | `id` | Brand name shown in the sidebar header, sign-in card, and browser `<title>` |
| `.Logo("/logo.svg")` | `""` (Tinoleaf leaf) | Custom logo image URL; **must** come from the same origin (`img-src 'self' data:`) |
| `.Locale(tinoleaf.Vi)` | `tinoleaf.Vi` | Default UI and server validation language (`tinoleaf.Vi` or `tinoleaf.En`) |
| `.Timezone("...")` | `"Asia/Ho_Chi_Minh"` | IANA time zone used for displayed dates and passed to `WidgetContext.Timezone` |
| `.Access(ability)` | Required | `auth.Ability[U]` deciding who may enter the panel |
| `.LoginGuard(fn)` | `nil` (`true`) | `func(user *U) bool` enforcing account status checks on sign-in and every request |
| `.NavigationGroup("...")` | Ungrouped | Starts a titled sidebar menu group; subsequent `.Resource(..)` calls belong to it |
| `.Resource(r)` | — | Registers a `*Resource[M, U]` in menu order |
| `.Widget(w)` | — | Appends a `*StatsWidget[U]`, `*ChartWidget[U]`, or `*TableWidget[M, U]` to the dashboard |
| `.GlobalSearchPlaceholder("...")` | Locale default | Custom placeholder shown inside the Topbar global search bar (`⌘K`) |

## Validation messages {#validation-messages}

When a panel uses `.Locale(tinoleaf.Vi)` (the default), Tinoleaf translates default English `go.laravel.com/validation` messages into Vietnamese on every `422` response from panel data routes (`_records`, `_action`, and other panel data endpoints), substituting the field's declared form or action-dialog label (nested keys such as `items.0.name` use the root `items` field's label).

- With `.Locale(tinoleaf.En)`, default English framework messages stay unchanged.
- Custom rule messages set via `.Message("...")` and Tinoleaf's own messages are always preserved as written.
- Sign-in and sign-out routes (`_login`, `_logout`) keep their own messages and are not rewritten.

:::cards
- navigation/global-search | Global search (⌘K) | Declare globally searchable columns on resources and customize the Topbar placeholder.
- panels/boot-checks | Boot checks | See every startup check `tinoleaf.New` performs during `laravel.New`.
- production | Production | Run a Go panel under a subpath with `AssetPrefix`, `SESSION_PATH`, and nginx.
:::
