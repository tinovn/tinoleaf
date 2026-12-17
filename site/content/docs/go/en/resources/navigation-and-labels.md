---
title: Labels, URLs and menu badges
navTitle: Labels and menu badges
description: Customize resource slugs, canonical integer and string record keys, singular and plural labels, two-layer icons, menu groups, and NavigationBadge counts in Go.
order: 36
---

A `tinoleaf.Resource[M, U]` configures its URL segment, menu placement, two-layer icon, singular and plural display names, and an optional live badge count in the sidebar.

## Slugs and canonical record key URLs {#slugs-and-urls}

- **`Slug`:** `Slug: "products"` defines the URL segment (`{path}/{slug}`). Boot checks verify that every slug is 1–64 characters long, does not start with `-`, uses only ASCII lowercase letters, digits, and `-`, and is unique within the panel.
- **Canonical primary keys in URLs:** record keys are always strings in JSON (`"12"`, UUIDs, ULIDs). For integer primary keys, Tinoleaf parses `{key}` with `strconv.ParseInt` and requires `strconv.FormatInt` to match the input string exactly—so `/admin/products/12/edit` works while `/admin/products/012/edit`, `12.0`, or `+12` returns `404`. String keys (without `/`) pass through unchanged.

## Labels, icons, and navigation groups {#labels-and-groups}

- **`Label` and `PluralLabel`:** `Label` holds the singular noun (`"đơn hàng"`), while `PluralLabel` names the sidebar item and list heading (`"Đơn hàng"`).
- **`Icon`:** `Icon: schema.IconClipboard` chooses one of the 48 two-layer icons from `github.com/tinovn/tinoleaf/go/schema`.
- **Navigation groups and menu clusters on `Panel`:** call `.NavigationGroup("Bán hàng")` on `NewPanel` before `.Resource(orders)` to group resources under a sidebar heading, or `.Cluster(slug, label, icon)` + `.ClusterSection(label)` to group auxiliary resources under a single sidebar item with a sectioned secondary menu (see Menu clusters on the Panels page). Resources whose `CanViewAny` ability denies the current user are omitted from `_schema` `navigation` and `Page.cluster` automatically.

## Live counts with `NavigationBadge` {#navigation-badge}

Set `NavigationBadge: func(ctx context.Context, user *U) (int64, error)` on `Resource` to show a live counter beside the menu item—such as pending orders in `Orders()`:

{{go-snippet:order-navigation-badge}}

- `NavigationBadge` runs on each `_schema` load for resources the user can view (`CanViewAny`).
- Leaving `NavigationBadge` `nil` omits the badge; returning a count renders the pill (`tabular-nums`) next to the label.
- If `NavigationBadge` returns an error, Tinoleaf reports it through the framework reporter and omits the badge without breaking the page response.

## Hiding a resource from navigation (`HiddenInNavigation`) {#hidden-in-navigation}

Set `HiddenInNavigation: true` on `Resource` for auxiliary resources (such as tags or lookup tables) that should stay reachable by direct URL, global search, and relationship fields without cluttering the sidebar:

{{go-snippet:tag-hidden-in-navigation}}

- Hidden resources are omitted from `_schema` `navigation` and `Page.cluster` items (empty navigation groups and cluster sections are dropped automatically) and skip `NavigationBadge`; when placed inside a `.Cluster(..)`, their own pages still carry `Page.cluster` while at least one other resource in the cluster is visible.
- All routes (`{path}/{slug}`, `_schema?page={slug}`, `_rows`, `_records`), permission checks (`200` when authorized, `403` when denied), global search hits, and relationship lookups (`NewSelect`, `NewMultiSelect`, `NewBelongsToMany`) remain unchanged.

:::cards
- panels | Panels | Organize navigation groups, branding, and dashboard widgets on `NewPanel`.
- reference/icons-and-colors | Icons, colors and layout tokens | Browse all 48 `schema.Icon` constants.
:::
