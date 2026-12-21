---
title: Navigation
navTitle: Overview
sectionTitle: Navigation
description: Organize sidebar navigation groups, live badges, clusters, and panel-wide ⌘K global search in Laravel PHP admin panels.
order: 85
---

Navigation keeps large Laravel PHP admin panels fast to move through using grouped sidebars, live numeric badges, clusters, and a **`⌘K` / `Ctrl+K`** global search box right in the top bar.

- **Sidebar and resource labels:** group items with `->navigationGroup('...')` on `Panel`, pick two-tone icons via `Resource::$icon` (`Tinoleaf\Schema\Icon`), and display live counts via `Resource::navigationBadge($user)`.
- **Navigation clusters (`cluster`):** collapse secondary resources into one sidebar item with a multi-section inner menu via `->cluster($slug, $label, $icon)` and `->clusterSection($label)`, automatically summing badges and filtering by `Policy::viewAny`.
- **Global search (`⌘K`):** jump to any navigation page (accent-insensitive) or open matching records directly via `GET {path}/_search`.

:::cards
- navigation/global-search | Global search (⌘K) | Configure `globallySearchableColumns()`, `globalSearchSubtitle()`, top bar placeholder, and server security rules.
- resources/navigation-and-labels | Navigation and labels | `$slug` rules, two-tone icons, groups, and `navigationBadge()`.
- panels | Panels | Arrange navigation groups, clusters, branding, search placeholder, and widgets in `PanelProvider`.
:::
