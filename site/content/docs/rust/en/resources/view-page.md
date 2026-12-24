---
title: View page
navTitle: View page
description: Enable the read-only record view route {path}/{slug}/{key} with Resource::infolist and ViewAction, projecting declared entries via _infolist under can_view.
order: 33.5
---

The view page (`{path}/{slug}/{key}`) renders a read-only record layout declared by `Resource::infolist`, completely separated from the editable `Resource::form`. Users who hold `can_view` without `can_update` can inspect the full record without seeing any form controls or edit buttons.

## Enabling the view page {#enabling-view-page}

Implement `Resource::infolist` on your resource and attach `ViewAction` to its table:

{{snippet:order-infolist}}

Attach `ViewAction` inside `Resource::table`:

```rust check="Table,ViewAction,EditAction,action"
Table::new()
    // ...
    .action(ViewAction)
    .action(EditAction)
```

- When a resource omits `infolist` (or returns an empty `Infolist`), the view route is disabled and clicking a row keeps opening the edit page directly.
- When a table attaches `ViewAction` on a resource whose `infolist` is empty, `Panel::check` fails at boot with guidance to define `fn infolist`.

## Navigation and header controls {#navigation-and-controls}

- **From the list table:** when the table declares `ViewAction` and a row has `_can.view == true`, clicking the row or choosing **View** in the row menu navigates to `{path}/{slug}/{key}`. If `_can.view` is `false`, clicking the row falls back to the edit page when `_can.update == true`.
- **On the view page:** the header displays breadcrumbs, the record title, any custom header actions, a **Delete** button (only when `can.delete == true`), and a primary **Edit** button linking to `{path}/{slug}/{key}/edit` (only when `can.update == true`). Without the **Edit** button, the first header action with `Color::Success` is the main button.
- **Strictly read-only:** the view page never renders `<input>`, `<textarea>`, `<select>`, or a save bar. When the resource declares `Resource::relations()`, related-records tables render below `Infolist` in read-only mode unless a relation explicitly opts in with `.allow_on_view()`.

## Strict projection and authorization {#projection-and-authorization}

The view page reads schema and data through two dedicated JSON endpoints:

| Endpoint | Authorization gate | Response |
| --- | --- | --- |
| `GET {path}/_schema?page={slug}/{key}` | panel + `can_view_any` + `query(user)` + `can_view` | `200 Page` (`kind: "view"`, carrying `infolist` and `can`) |
| `GET {path}/_infolist/{slug}/{key}` | panel + `can_view_any` + `query(user)` + `can_view` | `200 InfolistRecord` (`key`, `data`, `can`) |

1. **Projects only declared infolist entries:** separating `_infolist` from `_records` guarantees that edit-only form fields and internal model columns never leak onto the view page.
2. **Scoped relationship titles:** `TextEntry::relationship(..)` resolves titles under dotted keys (such as `"customer.name"`) through the target resource's `can_view_any` and `query(user)`; denied or missing targets return `null` and render the entry placeholder or `—`.
3. **Default-deny responses:** missing `can_view_any` or `can_view` answers `403`; keys outside `query(user)` or resources without an `infolist` answer `404`.

:::cards
- resources/relation-managers | Relation managers | Display `has_many` and `belongs_to_many` records below the view page.
- infolists | Infolists | Organize `InfolistSection`, `.aside()` cards, and all six read-only entry types.
- resources/authorization | Authorization | Coordinate `can_view_any`, `can_view`, `can_update`, and `can_delete`.
:::
