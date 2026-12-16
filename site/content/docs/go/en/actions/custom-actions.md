---
title: Custom actions
navTitle: Custom actions
groupTitle: Custom actions
description: Declare row/page NewAction, list NewHeaderAction, and NewBulkAction builders with mandatory CanRun abilities and boot-time validation in Go.
order: 60.4
---

Tinoleaf provides typed custom action builders sharing the `POST {path}/_action/{resource}/{action}` contract:

- **`NewAction[M, U]` / `NewActionWithInput[In, M, U]`** — attached to table rows via `Table.Action(...)` and/or edit page headers via `Resource.HeaderActions`.
- **`NewHeaderAction[U]` / `NewHeaderActionWithInput[In, U]`** — attached to list page headers via `Table.HeaderAction(...)` without targeting a single record.
- **`NewBulkAction[M, U]` / `NewBulkActionWithInput[In, M, U]`** — attached to the selected-rows toolbar via `Table.BulkAction(...)` (`1` to `100` record keys in `ids`).

:::showcase action-custom

## Real-world `Orders` example {#shop-example}

The Go Shop demo declares three order actions (`confirm-order`, `cancel-order`, `mark-paid`) and shares single-record builders between table rows and edit page headers:

{{go-snippet:order-custom-actions}}

## Registering on `*Table` and `*Resource` {#registration}

```go check="NewTable,Action,HeaderAction,BulkAction,HeaderActions,RecordAction"
confirmOrder := confirmOrderAction()
cancelOrder := cancelOrderAction()

&tinoleaf.Resource[models.Order, models.User]{
	Slug: "orders",
	Table: func(o *models.Order) *tinoleaf.Table {
		return tinoleaf.NewTable().
			HeaderAction(recalculateStockAction()).
			Action(confirmOrder).
			Action(cancelOrder).
			BulkAction(markPaidAction())
	},
	HeaderActions: []tinoleaf.RecordAction[models.Order, models.User]{
		confirmOrder,
		cancelOrder,
	},
}
```

## List header actions (`NewHeaderAction`) {#header-action}

Use `NewHeaderAction[U](name, label)` for table-level operations that do not target a specific record. When `CanRun` denies the current user, `GET _schema` omits the button from `table.header_actions`:

```go check="NewHeaderAction,IconBolt,ColorInfo,ConfirmTypeName,CanRun,Handle,ActionContext,ActionOutcome,ActionSuccess"
tinoleaf.NewHeaderAction[models.User]("recalculate-stock", "Sync inventory").
	Icon(schema.IconBolt).
	Color(schema.ColorInfo).
	ConfirmTypeName(
		"Sync store inventory",
		"This recalculates stock across all orders.",
	).
	CanRun(func(ctx context.Context, u *models.User) error {
		return auth.Allow(u.IsAdmin)
	}).
	Handle(func(ctx tinoleaf.ActionContext[models.User]) (tinoleaf.ActionOutcome, error) {
		return tinoleaf.ActionSuccess("Inventory synced"), nil
	})
```

## Mandatory `CanRun` and boot-time checks {#boot-checks}

`(*Panel[U]).check()` refuses to boot whenever a custom action violates any safety rule:

1. **Mandatory `CanRun` and `Handle`:** there is no allow-by-default fallback; omitting `CanRun` or `Handle` fails panel startup.
2. **Valid, unique, non-reserved slugs:** names must satisfy slug syntax and cannot collide with `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, or `bulk_force_delete`.
3. **Shared row + edit header actions:** reusing a name across `Table.Action` and `Resource.HeaderActions` is allowed only when both definitions emit identical schemas.
4. **Type and relation integrity:** model/user types must match `Resource[M, U]`, `MinReason` must be in `1..=500`, and every relationship `NewInputSelect` field in a dialog must target a model registered in the panel.

## What the server checks {#server-checks}

`POST {path}/_action/{resource}/{action}` checks in this order and stops at the first step that fails:

1. The action exists on the resource (`404` otherwise) and the user passes `CanViewAny` (`403`).
2. A single-record action needs a `key` inside `Query(ctx, user)` (`404`). A bulk action needs 1 to 100 `ids` (`422`); one key outside `Query(ctx, user)` refuses the whole batch with `404`.
3. `CanRun` runs **before** any input is checked: a user without permission gets `403`, never `422`. In a bulk action, records refused by `CanRun` are skipped and the notification says how many; when it refuses the whole batch, nothing runs and a warning is returned.
4. The reason is trimmed, at most 1,000 characters, and at least `MinReason` characters for an action with `.ConfirmReason(..)`; then the dialog fields into `In`. Relationship keys must be records the user may see in the target resource. A failure is a `422` on that field.
5. The handler runs in one transaction. A handler that returns an error rolls everything back. For a single-record action, when the record is no longer in `Query(ctx, user)` afterwards (owner changed, record deleted), the transaction is rolled back and the answer is `403`.

The dialog's `In` type may not have an `Authorize` method: who may run the action is `CanRun`'s job. Each table row carries `_can.actions`, so the buttons a user may not run are hidden.

## Returning `ActionOutcome`: `WithRedirect` and `FillForm` {#action-outcome}

Handlers return an `ActionOutcome` with one of four notification tones (`ActionSuccess`, `ActionWarning`, `ActionDanger`, `ActionInfo`), optional `.WithBody(...)`, optional in-panel `.WithRedirect(pageID)` (in-panel page IDs only, such as `"orders"` or `"products/42/edit"`), and optional `.FillForm(values)` to populate edit form fields:

```go check="ActionSuccess,WithBody,WithRedirect"
return tinoleaf.ActionSuccess("Order confirmed").
	WithBody("The order moved to Shipping.").
	WithRedirect("orders"), nil
```

### Populating edit forms without saving (`FillForm`) {#fill-form}

Call `.FillForm(map[string]any{...})` from a single-record action (edit page header) to pre-fill form fields **without writing to the database**. The Go Shop demo uses this for **"Viết mô tả mẫu"** (`draft-description`):

{{go-snippet:product-fill-description}}

Server filtering and UI rules for `FillForm`:

- **Server-side filtering:** the server keeps `fill_form` only for **single-record resource actions** (`Table.Action` and `Resource.HeaderActions`), dropping any key that is not a declared field of `Resource.Form`. For bulk actions (`NewBulkAction`) and list-header actions (`NewHeaderAction`), the server strips `fill_form` completely.
- **Edit-page behavior:** the renderer applies `fill_form` only when triggered from that record's edit page header, marks the form dirty (`SaveBar`), and offers a single-step **Undo** button (cleared when the user edits further or saves).
- **Drafting from scratch:** create pages do not apply `FillForm`; use a list `NewHeaderAction` to create a draft record and return `.WithRedirect("products/<id>/edit")`.

:::cards
- actions/modals-and-forms | Confirmation dialogs and modal forms | Simple confirm, type-name, required reason, and typed `WithInput` dialog forms.
- actions/bulk-delete-action | BulkDeleteAction | Built-in transactional bulk delete.
:::
