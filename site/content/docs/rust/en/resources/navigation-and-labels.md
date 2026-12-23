---
title: Labels, URLs and menu badges
navTitle: Labels and menu badges
description: Customize resource slugs, canonical record key URLs, singular and plural labels, two-layer menu icons, menu groups, and live navigation_badge counts.
order: 36
---

A resource controls its URL segment, menu placement, icon, singular and plural display names, and an optional live badge count in the sidebar.

## Slugs and canonical record key URLs {#slugs-and-urls}

- **`SLUG`:** `const SLUG: &'static str = "products";` defines the URL segment (`{path}/{slug}`). `Panel::check` enforces that slugs are 1–64 characters long, do not start with `-`, use only ASCII lowercase letters, digits, and `-`, and are unique within the panel.
- **Canonical primary keys in URLs:** Tinoleaf parses `{key}` using the model's primary-key type and requires the formatted key to match the URL string byte-for-byte. For an integer primary key, `/admin/products/12/edit` succeeds while `/admin/products/012/edit` or `/admin/products/12.0/edit` returns `404`, ensuring every record has exactly one canonical URL.

## Labels, icons, and navigation groups {#labels-and-groups}

- **`label()` and `plural_label()`:** `label()` returns the singular noun (such as `"đơn hàng"`, used in action prompts and fallback edit titles) while `plural_label()` returns the heading shown in the sidebar and on the list page (`"Đơn hàng"`).
- **`ICON`:** `const ICON: Icon = Icon::Clipboard;` picks one of the 48 two-layer icons from Tino Design System v2 (`tinoleaf::schema::Icon`).
- **Navigation groups and menu clusters on `Panel`:** call `.navigation_group("Bán hàng")` on `Panel` before `.resource::<OrderResource>()` to group related resources under a sidebar heading, or call `.cluster(slug, label, icon)` with optional `.cluster_section("...")` to collapse related resources under one sidebar entry with secondary navigation (`Page.cluster`). Resources added before any `navigation_group` or `cluster` appear ungrouped at the top of the menu, and resources where `can_view_any(user)` returns `false` are omitted from `_schema` `navigation` and `cluster` automatically.

## Live counts with `navigation_badge` {#navigation-badge}

Implement the optional `navigation_badge(user)` method on `Resource` to display a live count beside the menu item—such as orders waiting to be fulfilled in `OrderResource`:

{{snippet:order-navigation-badge}}

- `navigation_badge` runs on each `_schema` request for resources the user can view (`can_view_any`).
- Returning `Ok(None)` hides the badge; returning `Ok(Some(count))` renders the count pill (`tabular-nums`).
- If `navigation_badge` returns an `Err(..)`, Tinoleaf reports the error once through `laravel::report` and omits the badge rather than failing the entire page load.

Set the color of the count with `navigation_badge_color(user)` (Rust version, since `0.4`):

```rust check="Resource,navigation_badge_color,Color"
fn navigation_badge_color(_user: &User) -> Option<Color> {
    Some(Color::Warning)
}
```

- It is asked only when the count is above 0. `None`, the default, keeps the usual color.
- The item of a cluster or [tabs](/docs/rust/0.x/panels#tabs) shows the strongest color among its pages that have a count: danger, then warning, info, success, neutral.

## Hiding a resource from navigation (`HIDDEN_IN_NAVIGATION`) {#hidden-in-navigation}

Set `const HIDDEN_IN_NAVIGATION: bool = true;` on `Resource` for auxiliary resources (such as tags or lookup tables) that should remain reachable by direct URL, global search, and relationship fields without cluttering the sidebar:

{{snippet:tag-hidden-in-navigation}}

- Hidden resources are omitted from `_schema` `navigation` and `Page.cluster` sub-items (empty groups and cluster sections are dropped automatically; pages of a hidden resource inside a cluster still carry `Page.cluster` when visible siblings exist) and skip `navigation_badge`.
- All routes (`{path}/{slug}`, `_schema?page={slug}`, `_rows`, `_records`), permission checks (`200` when authorized, `403` when denied), global search hits, and relationship lookups (`Select`, `MultiSelect`, `RelationManager`) remain unchanged.

:::cards
- panels | Panels | Organize navigation groups, branding, and dashboard widgets on `Panel`.
- reference/icons-and-colors | Icons, colors and layout tokens | Browse all 48 `Icon` variants available for resources and widgets.
:::
