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

## Returning `ActionOutcome` {#action-outcome}

Handlers return an `ActionOutcome` with one of four notification tones (`ActionSuccess`, `ActionWarning`, `ActionDanger`, `ActionInfo`), optional `.WithBody(...)`, and optional in-panel `.WithRedirect("orders")`:

```go check="ActionSuccess,WithBody,WithRedirect"
return tinoleaf.ActionSuccess("Order confirmed").
	WithBody("The order moved to Shipping.").
	WithRedirect("orders"), nil
```

:::cards
- actions/modals-and-forms | Confirmation dialogs and modal forms | Simple confirm, type-name, required reason, and typed `WithInput` dialog forms.
- actions/bulk-delete-action | BulkDeleteAction | Built-in transactional bulk delete.
:::
