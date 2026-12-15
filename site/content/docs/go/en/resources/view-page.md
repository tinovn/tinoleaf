---
title: View page
navTitle: View page
description: Enable the read-only record view route {path}/{slug}/{key} with Resource.Infolist and ViewAction in Go, projecting declared entries via _infolist under CanView.
order: 33.5
---

The view page (`{path}/{slug}/{key}`) renders a read-only record layout declared by `Resource.Infolist`, completely separated from the editable `Resource.Form`. Users who hold `CanView` without `CanUpdate` can inspect the full record without seeing any form controls or edit buttons.

## Enabling the view page {#enabling-view-page}

Set `Infolist: func(o *models.Order) *tinoleaf.Infolist` on your resource and call `.ViewAction()` on its table:

{{go-snippet:order-infolist}}

Call `.ViewAction()` inside `Resource.Table`:

```go check="NewTable,ViewAction,EditAction"
tinoleaf.NewTable().
	// ...
	ViewAction().
	EditAction()
```

- When `Resource.Infolist` is `nil` or returns an empty `NewInfolist()`, the view route stays disabled and clicking a row continues opening the edit page directly.
- When a table attaches `ViewAction()` on a resource whose `Infolist` is `nil` or empty, `tinoleaf.New` returns a startup error instructing you to declare `Infolist`.

## Navigation and header controls {#navigation-and-controls}

- **From the list table:** when the table declares `ViewAction` and a row has `_can.view == true`, clicking the row or choosing **View** in the row menu navigates to `{path}/{slug}/{key}`. If `_can.view` is `false`, clicking the row falls back to the edit page when `_can.update == true`.
- **On the view page:** the header displays breadcrumbs, the record title, any custom header actions, a **Delete** button (only when `can.delete == true`), and a primary **Edit** button linking to `{path}/{slug}/{key}/edit` (only when `can.update == true`).
- **Strictly read-only:** the view page never renders `<input>`, `<textarea>`, `<select>`, or a save bar. When the resource sets `Resource.Relations`, related-records tables appear below `Infolist` in read-only mode unless a relation opts in with `.AllowOnView()`.

## Strict projection and authorization {#projection-and-authorization}

The view page reads schema and data through two dedicated JSON endpoints:

| Endpoint | Authorization gate | Response |
| --- | --- | --- |
| `GET {path}/_schema?page={slug}/{key}` | panel + `CanViewAny` + `Query(ctx, user)` + `CanView` | `200 Page` (`kind: "view"`, carrying `infolist` and `can`) |
| `GET {path}/_infolist/{slug}/{key}` | panel + `CanViewAny` + `Query(ctx, user)` + `CanView` | `200 InfolistRecord` (`key`, `data`, `can`) |

1. **Projects only declared infolist entries:** separating `_infolist` from `_records` guarantees that edit-only form fields and internal model columns never leak onto the view page.
2. **Scoped relationship titles:** `NewTextEntry(&o.CustomerID).Relationship(..)` resolves titles under dotted keys (such as `"customer.name"`) through the target resource's `CanViewAny` and `Query(ctx, user)`; denied or missing targets return `null` and render `Placeholder` or `—`.
3. **Default-deny responses:** missing `CanViewAny` or `CanView` answers `403`; keys outside `Query(ctx, user)` or resources without an `Infolist` answer `404`.

:::cards
- resources/relation-managers | Relation managers | Display `NewHasMany` and `NewBelongsToMany` records below the view page.
- infolists | Infolists | Organize `NewInfolistSection`, `.Aside()` cards, and all six read-only entry types.
- resources/authorization | Authorization | Coordinate `CanViewAny`, `CanView`, `CanUpdate`, and `CanDelete`.
:::
