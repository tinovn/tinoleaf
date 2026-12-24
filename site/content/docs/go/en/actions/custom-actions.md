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

1. **Mandatory `CanRun` and `Handle` (or `URL`):** there is no allow-by-default fallback; omitting `CanRun` always fails startup. Executable actions require `Handle`; link actions configured with `.URL(..)` omit `Handle` and cannot combine with `Handle`, `Field`, or `Confirm*`, while `.NewTab()` requires `.URL(..)`.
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

## Link actions (`URL` and `NewTab`) {#link-actions}

When an action only needs to navigate to a record-derived URL rather than calling `POST _action`, use `.URL(func(*M) string)` (return `""` to hide the button for that record) and optional `.NewTab()` on `NewAction[M, U]` (no input struct). Link actions work on edit/view page headers (`Resource.HeaderActions`) and table rows (`Table.Action`), and are intentionally outside `NewHeaderAction`, `NewBulkAction`, and `NewActionWithInput`.

Page-header link action (**"Xem danh mục"**) on products in the Go Shop example:

{{go-snippet:product-link-action}}

Row link action (**"Xem khách hàng"**) opening in a new tab on the orders table (hidden for walk-in orders without `CustomerID`):

{{go-snippet:order-row-link-action}}

Server, security, and boot-check rules:

- **Interaction with `CanRun`:** `CanRun` remains mandatory and always runs **first**; the `URL` callback is invoked **only after** `CanRun` returns `true` (and never on trashed rows).
- **Schema and row data:** `Table.actions` emits `link: true` (and `new_tab: true` when set) with no `url`. Per row, `_can.actions[name]` is `true` only when `CanRun` passes, the row is not trashed, and the URL is valid; `_action_urls[name]` is present if and only if `_can.actions[name]` is `true`. On edit/view `Page.actions`, link actions are emitted (with `url`) only when `CanRun` passes and the URL is valid.
- **URL rule:** enforces the shared safe relative URL rule (starts with `/`, second character is not `/`, no `\`, no whitespace or control characters, at most `2048` characters). Unsafe URLs are treated as absent and log `warn` at most once per action per request.
- **`POST _action` rejected:** calling `POST {path}/_action/{resource}/{name}` for a link action always returns `404` as if the action did not exist, before reading the request body or checking resource permissions.
- **Boot checks:** fails startup if `.URL(..)` is combined with `.Handle(..)`, `.Field(..)`, or any `.Confirm*(..)`, or if `.NewTab()` is called without `.URL(..)`.
- **Rendering:** renders a native `<a href>` (full page load bypassing the SPA router) with the action's colour and icon; `.NewTab()` adds `target="_blank" rel="noopener noreferrer"` and a screen-reader hint.
- **Records in the trash:** the page of a deleted record keeps its link actions and leaves out those that run on the server, which take only records outside the trash (since `0.4.3`). In a table, neither kind is offered on such a row.

## Request context for audit logs {#request-context}

`tinoleaf.RequestContextFrom(ctx)` gives the request a panel is handling: the panel, the signed-in user's id and roles, the client's IP address and source port, and the request id. It works with the `ActionContext` of a handler, the context of a resource's `Create`, `Update` and `Delete`, of `BeforeReorder`, and of any code they pass their context to, with their signatures unchanged:

```go check="RequestContextFrom,UserID,IP,Port,RequestID,Delete"
Delete: func(ctx context.Context, user *User, payout *Payout) error {
	request, _ := tinoleaf.RequestContextFrom(ctx)
	if err := audit.Record(ctx, "payout.delete", request.UserID, request.IP, request.Port, request.RequestID); err != nil {
		return err
	}
	return model.Delete(ctx, payout)
},
```

| Field | Value |
|---|---|
| `PanelID` | The panel's id, such as `admin`. |
| `UserID` | The signed-in user's `AuthIdentifier()`, as in `GET _me`. |
| `UserRoles` | What `Panel.UserRoles` gives for the user; `""` without it. |
| `IP` | The client's address as the framework reports it (`r.IP()`): behind a trusted proxy (`m.Proxies`), the nearest `X-Forwarded-For` hop that is not a trusted proxy; otherwise the connection's peer. The framework drops forwarded headers from any other peer. |
| `Port` | The client's source port: the connection's own port when `IP` is the peer; behind a trusted proxy, the port written with that address in `X-Forwarded-For` (`203.0.113.7:54321`), else `0`. Never `X-Forwarded-Port`, which is the port the client connected to. |
| `RequestID` | The id every log line of the request carries, returned in `X-Request-Id`. A client may send its own, so use it to correlate logs, not as a secret or unique key. |

- **Behind nginx:** to log source ports, have the proxy write the port with the address, for example `proxy_set_header X-Forwarded-For "$remote_addr:$remote_port";`.
- **Where it is set:** every signed-in request of a panel, after `Access` and `LoginGuard`; not on `_login`. Outside a panel request, `RequestContextFrom` returns `false`.
- **Authorization:** action handlers also get the user as `ctx.User`, so the application can check its own rules (role, amount limits) and refuse before acting.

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
