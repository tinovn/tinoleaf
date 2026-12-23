---
title: Navigation
navTitle: Overview
sectionTitle: Navigation
description: Organize sidebar groups, live badges, and panel-wide ⌘K global search on the Topbar for a Rust admin panel.
order: 85
---

Navigation helps operators move quickly across every resource in the admin panel using grouped sidebar links, live counters, and the **`⌘K` / `Ctrl+K`** global search bar on the `Topbar`.

- **Sidebar groups and labels:** organize resources under headings with `.navigation_group("...")` on `Panel`, choose a two-layer `Resource::ICON`, and display live counts via `Resource::navigation_badge(user)`.
- **Menu clusters (`cluster`):** fold secondary resources behind one sidebar entry and secondary menu using `.cluster(slug, label, icon)` and `.cluster_section("...")` on `Panel`; see the `Panels` page for call order, root routing, and boot checks.
- **Pages as tabs (`tabs`):** keep one item inside a menu group and show its pages as a [row of tabs](/docs/rust/0.x/panels#tabs) with `.tabs(slug, label, icon)` and `.end_tabs()`.
- **Home page per user (`home`):** replace the dashboard with [a page chosen for each user](/docs/rust/0.x/panels#home).
- **Panel-wide global search (`⌘K`):** jump to matching navigation pages (accent-insensitive) or open records directly through `GET {path}/_search` from any screen.

:::cards
- navigation/global-search | Global search (⌘K) | Declare searchable string columns and subtitles on a Resource, customize the Panel placeholder, and review authorization rules.
- resources/navigation-and-labels | Labels, URLs and menu badges | Slugs, two-layer icons, menu groups, and live `navigation_badge` counts.
- panels | Panels | Configure navigation groups, branding, global search placeholder, and widgets on `Panel`.
:::
