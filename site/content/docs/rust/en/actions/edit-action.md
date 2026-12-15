---
title: EditAction
navTitle: EditAction
groupTitle: Row actions
description: Row action opening the record edit page on Rust tables, gated per row by Resource::can_update and re-verified on the server.
order: 60.1
---

`EditAction` attaches an **Edit** entry to each row's action menu on a resource list table. The renderer shows the action only on rows where `_can.update == true` in `GET {path}/_rows/{resource}`, while the server independently enforces `Resource::can_view` when loading the edit form and `Resource::can_update` before validating `PATCH` input.

:::showcase action-edit

## Usage {#usage}

```rust check="Table,TextColumn,MoneyColumn,EditAction,make,label,sortable,action"
Table::new()
    .column(TextColumn::make(Product::name).label("Product").sortable())
    .column(MoneyColumn::make(Product::price).label("Price").sortable())
    .action(EditAction)
```

## Options {#options}

### `Table::action(EditAction)` {#table-action}

Registers the edit row action on `Table<M>`. `EditAction` is a unit struct (`pub struct EditAction;`) converting into `RowAction::Edit` in schema v1.

```rust check="Table,EditAction,action"
Table::new().action(EditAction)
```

### `Resource::can_update` and `Resource::can_view` {#can-update}

`can_update(user, &record)` sets `_can.update` on each projected row and guards `PATCH {path}/_records/{resource}/{key}` with `403` before input validation runs. Opening `{path}/{slug}/{key}/edit` loads the record through `query(user)` and checks `can_view(user, &record)`.

```rust check="can_update,update"
fn can_update(user: &Self::User, record: &Self::Model) -> bool {
    ProductPolicy::update(user, record)
}
```

### `Resource::update` and `UpdateInput` {#update-handler}

Applies validated partial updates (`PATCH`) inside a database transaction. If the modified record no longer matches `Resource::query(user)`, Tinoleaf rolls back the transaction and responds with `403`.

```rust check="Model,save"
async fn update(mut record: Product, input: UpdateProduct) -> laravel::Result<Product> {
    if let Some(price) = input.price {
        record.price = price;
    }
    record.save().await
}
```

## Testing {#testing}

```rust check="get,patch,acting_as,json,assert_ok,assert_status"
let rows = app.get("/admin/_rows/products").acting_as(&admin).await;
rows.assert_ok();

app.patch("/admin/_records/products/1")
    .acting_as(&viewer)
    .json(serde_json::json!({ "price": 120_000 }))
    .await
    .assert_status(403);
```

:::cards
- actions/delete-action | DeleteAction | Single-record delete action with a confirmation dialog.
- resources/create-and-edit-pages | Create and edit pages | How `UpdateInput`, relationship checks, and post-write scope guards work.
:::
