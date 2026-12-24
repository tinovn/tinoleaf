---
title: Custom actions
navTitle: Custom actions
groupTitle: Custom actions
description: Declare row/page Action, list HeaderAction, and BulkCustomAction builders with mandatory can_run checks and boot-time validation in Rust.
order: 60.4
---

Tinoleaf provides three typed custom action builders sharing the `POST {path}/_action/{resource}/{action}` contract:

- **`Action<M, U>`** — attached to each table row via `Table::action(...)` and/or edit page headers via `Resource::header_actions()`.
- **`HeaderAction<U>`** — attached to a list page header via `Table::header_action(...)` without targeting a single record.
- **`BulkCustomAction<M, U>`** — attached to the selected-rows toolbar via `Table::bulk_action(...)` (`1` to `100` record keys in `ids`).

:::showcase action-custom

## Real-world `OrderResource` example {#shop-example}

The Shop demo declares three order actions (`confirm-order`, `cancel-order`, `mark-paid`) and shares single-record builders between the table row menu and edit page header:

{{snippet:order-custom-actions}}

## Registering on `Table` and `Resource` {#registration}

```rust check="Table,Resource,ResourceAction,action,header_action,bulk_action,header_actions"
impl Resource for OrderResource {
    fn table(table: Table<Order>) -> Table<Order> {
        table
            .header_action(recalculate_stock_action())
            .action(confirm_order_action())
            .action(cancel_order_action())
            .bulk_action(mark_paid_action())
    }

    fn header_actions() -> Vec<ResourceAction<Self::Model, Self::User>> {
        vec![
            confirm_order_action().into(),
            cancel_order_action().into(),
        ]
    }
}
```

## List header actions (`HeaderAction`) {#header-action}

Use `HeaderAction::make(name, label)` for table-level operations that do not target a specific record. When `can_run(user)` returns `false`, `GET _schema` omits the button from `table.header_actions`:

```rust check="HeaderAction,Icon,Color,ActionOutcome,make,icon,color,confirm_type_name,can_run,handle,success"
HeaderAction::<User>::make("recalculate-stock", "Sync inventory")
    .icon(Icon::Bolt)
    .color(Color::Info)
    .confirm_type_name(
        "Sync store inventory",
        "This recalculates stock across all orders.",
    )
    .can_run(|user| user.is_admin)
    .handle(|_ctx| async move {
        Ok(ActionOutcome::success("Inventory synced"))
    })
```

## Link actions (`url` and `new_tab`) {#link-actions}

On a single-record `Action<M, U>` without dialog input (`NoInput`), call `.url(|record: &M| -> Option<String>)` (and optionally `.new_tab()`) instead of `.handle(..)` to render a plain `<a href>` link button (full-page navigation bypassing the SPA router) on edit/view page headers (`Resource::header_actions`) or table rows (`Table::action`).

Page header link action in Shop (`ProductResource::header_actions`):

{{snippet:product-link-action}}

Row link action opening in a new tab in Shop (`OrderResource::table`):

{{snippet:order-row-link-action}}

- **Authorization before URL evaluation:** the server always evaluates `.can_run(user, record)` **first** and calls the `.url(..)` closure only when `can_run` returns `true` (and on rows, only when the record is not in the trash).
- **Hiding per record:** returning `None` hides the action for that record (`_can.actions[name] = false` with no `_action_urls` entry on rows; omitted from `Page.actions` on edit/view pages).
- **Safe relative URL rule:** URLs must start with `/` (not `//`), contain no `\`, whitespace, or control characters, and be at most `2048` characters (the same rule as `TextColumn::url` and `TextEntry::url`). Invalid URLs are dropped and logged at most once per action per request.
- **`new_tab()`:** adds `target="_blank" rel="noopener noreferrer"` and screen-reader text announcing a new tab.
- **`external_url()`** (Rust version, since `0.4.2`): the address opens another site, always in a new tab. Only complete `https://` addresses without a user name or password pass, as with [`TextEntry::external_url`](/docs/rust/0.x/infolists/text-entry#external-url). Any other address, a path of this site too, hides the action for that record.
- **Not runnable via `POST _action`:** `POST {path}/_action/{resource}/{name}` for a link action answers `404` immediately, before reading the request body or checking resource permissions.
- **Scope:** link actions are available on `Action<M, U>` and `HeaderAction<U>` without dialog input, not on `with_input` or `BulkCustomAction`.
- **Records in the trash:** the page of a deleted record keeps its link actions and leaves out those that run on the server, which take only records outside the trash (since `0.4.3`). In a table, neither kind is offered on such a row.

```rust check="Action,make,can_run,url,external_url"
Action::<Order, User>::make("invoice-site", "Open invoice")
    .can_run(|user: &User, _: &Order| user.role == "admin")
    .url(|order: &Order| order.invoice_url.clone())
    .external_url()
```

A `HeaderAction` on a list page or a custom page has no record, so its address is fixed. It may carry a query, for a page of the panel that opens with something ready:

```rust check="HeaderAction,url,can_run"
HeaderAction::<User>::make("schedule", "Schedule a post")
    .can_run(|user: &User| user.role == "admin")
    .url("/admin/calendar?post=new")
```

- A page of this panel opens in place, without reloading. Other paths of the app load the full page.
- An `https://` address is allowed here, because it is written in code, and always opens in a new tab.
- `Panel::check()` refuses anything else: `//host`, `http://`, `javascript:`, addresses with a user name, `\`, white space, or control characters.

## Mandatory `can_run` and boot-time checks {#boot-checks}

`Panel::check()` refuses to boot (`PanelError`) whenever a custom action violates any safety rule:

1. **Mandatory `can_run` and handler (or `.url(..)`):** there is no allow-by-default fallback; omitting `.can_run(...)` fails startup, and non-link actions require `.handle(...)` / `.handle_batch(...)`.
2. **Link action constraints:** `.url(..)` cannot be combined with `.handle(..)`, `.field(..)`, or any `.confirm*(..)` option; `.new_tab()` and `.external_url()` require `.url(..)`.
3. **Valid, unique, non-reserved slugs:** names must satisfy slug syntax and cannot collide with `bulk_delete`, `edit`, `delete`, `view`, `restore`, `force_delete`, `bulk_restore`, or `bulk_force_delete`.
4. **Shared row + edit header actions:** reusing a name across `Table::action` and `Resource::header_actions` is allowed only when both definitions emit identical schemas (extract a helper function as in Shop).
5. **Type and relation integrity:** the action's `User` type must match `Resource::User`, `min_reason` must be in `1..=500`, and every relationship `Select` field in a dialog must target a model registered in the panel.

## What the server checks {#server-checks}

`POST {path}/_action/{resource}/{action}` checks in this order and stops at the first step that fails:

1. The action exists on the resource (`404` otherwise) and the user passes `can_view_any` (`403`).
2. A single-record action needs a `key` inside `query(user)` (`404`). A bulk action needs 1 to 100 `ids` (`422`); one key outside `query(user)` refuses the whole batch with `404`.
3. `can_run` runs **before** any input is checked: a user without permission gets `403`, never `422`. In a bulk action, records refused by `can_run` are skipped and the notification says how many; when it refuses the whole batch, nothing runs and a warning is returned.
4. The reason is trimmed, at most 1,000 characters, and at least `min_reason` characters for an action with `.confirm_reason(..)`; then the dialog fields. Relationship keys must be records the user may see in the target resource. A failure is a `422` on that field.
5. The handler runs in one transaction on the model's connection. A failing handler rolls everything back. For a single-record action, when the record is no longer in `query(user)` afterwards (owner changed, record deleted), the transaction is rolled back and the answer is `403`.

Each table row carries `_can.actions`, so the buttons a user may not run are hidden.

## Request context for audit logs {#request-context}

`tinoleaf::RequestContext::current()` gives the request a panel is handling: the panel, the signed-in user's id and roles, the client's IP address and source port, and the request id. It works in custom action handlers, in a resource's `create`, `update` and `delete`, in `before_reorder`, and in any code they call, with their signatures unchanged:

```rust check="RequestContext,current,panel_id,user_id,user_roles,ip,port,request_id,Resource,delete"
async fn delete(record: Payout) -> laravel::Result<()> {
    let request = tinoleaf::RequestContext::current().expect("a panel request");
    audit::record(
        "payout.delete",
        &request.user_id,
        request.ip,
        request.port,
        request.request_id.as_deref(),
    )
    .await?;
    record.delete().await?;
    Ok(())
}
```

| Field | Value |
|---|---|
| `panel_id` | The panel's id, such as `admin`. |
| `user_id` | The signed-in user's auth id as text, as in `GET _me`. |
| `user_roles` | What `Panel::user_roles` gives for the user; `None` without it. |
| `ip` | The client's address as the framework reports it (`request.ip()`): behind a trusted proxy (`middleware.trust_proxies([..])`), the nearest `X-Forwarded-For` hop that is not a trusted proxy; otherwise the connection's peer. The framework drops forwarded headers from any other peer. |
| `port` | The client's source port: the connection's own port when `ip` is the peer; behind a trusted proxy, the port written with that address in `X-Forwarded-For` (`203.0.113.7:54321`), else `None`. Never `X-Forwarded-Port`, which is the port the client connected to. |
| `request_id` | The id every log line of the request carries, returned in `X-Request-Id`. A client may send its own, so use it to correlate logs, not as a secret or unique key. |

- **Behind nginx:** to log source ports, have the proxy write the port with the address, for example `proxy_set_header X-Forwarded-For "$remote_addr:$remote_port";`.
- **Where it is set:** every signed-in request of a panel, after `access(..)` and `login_guard(..)`; not on `_login`. It is `None` outside a panel request, and in a task spawned with `tokio::spawn` or `laravel::task::spawn`: read it first and move the copy in.
- **Authorization:** action handlers also get the user as `ctx.user`, so the app can check its own rules (role, amount limits) and refuse with `422` or `403` before acting.

## Returning `ActionOutcome` (`redirect` and `fill_form`) {#action-outcome}

Handlers return an `ActionOutcome` with one of four notification tones (`ActionOutcome::success`, `warning`, `danger`, `info`), optional `.body(...)`, optional in-panel `.redirect("orders")` (navigates inside the panel via page id), and optional `.fill_form(map)` to populate unsaved fields on the edit form:

```rust check="ActionOutcome,success,body,redirect"
Ok(ActionOutcome::success("Order confirmed")
    .body("The order moved to Shipping.")
    .redirect("orders"))
```

### Populating edit form fields (`fill_form`) {#fill-form}

Single-record actions on a resource (edit/view page header actions and row actions) may return `.fill_form(map)` with unsaved field values. The server strips any key that is not a declared field of the resource's form, and drops `fill_form` completely on bulk actions and list header actions. When triggered from the record's edit page header, the renderer applies the values into unsaved form state (marking the form dirty with a one-step Undo button, without saving automatically):

{{snippet:product-fill-description}}

Create pages do not support `fill_form`; to draft a new record, create it from a list `HeaderAction` and call `.redirect(format!("products/{}/edit", record.id))`.

:::cards
- actions/modals-and-forms | Confirmation dialogs and modal forms | Simple confirm, type-name, required reason, and typed dialog input forms.
- actions/bulk-delete-action | BulkDeleteAction | Built-in transactional bulk delete.
:::
