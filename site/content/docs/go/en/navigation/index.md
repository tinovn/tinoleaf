---
title: Navigation
navTitle: Overview
sectionTitle: Navigation
description: Organize sidebar groups, live badges, and panel-wide ⌘K global search on the Topbar for a Go admin panel.
order: 85
---

Navigation helps operators move quickly across every resource in a Go admin panel using grouped sidebar links, live counters, and the **`⌘K` / `Ctrl+K`** global search bar on the `Topbar`.

- **Sidebar groups and labels:** organize resources under headings with `.NavigationGroup("...")` on `Panel`, choose a two-layer `Resource.Icon`, and display live counts via `Resource.NavigationBadge`.
- **Menu clusters:** fold secondary resources under a single sidebar item with a sectioned secondary menu using `.Cluster(slug, label, icon)` and `.ClusterSection(label)`, automatically summing visible `NavigationBadge` counts and filtering by `CanViewAny`.
- **Panel-wide global search (`⌘K`):** jump to matching navigation pages (accent-insensitive) or open records directly through `GET {path}/_search` from any screen.

:::cards
- navigation/global-search | Global search (⌘K) | Declare `GlobalSearchColumns`, `GlobalSearchSubtitle`, customize the Panel placeholder, and review authorization rules.
- resources/navigation-and-labels | Labels, URLs and menu badges | Slugs, two-layer icons, menu groups, and live `NavigationBadge` counts.
- panels | Panels | Configure navigation groups, branding, global search placeholder, and widgets on `NewPanel`.
:::
