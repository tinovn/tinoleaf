---
title: EditAction
navTitle: EditAction
groupTitle: Row actions
description: Row action opening the record edit page on Go tables, gated per row by Resource.CanUpdate and re-verified on the server.
order: 60.1
---

`Table.EditAction()` attaches an **Edit** entry to each row's action menu on a resource list table. The renderer displays it only on rows where `_can.update == true` in `GET {path}/_rows/{resource}`, while the server independently checks `Resource.CanView` when loading the edit form and `Resource.CanUpdate` before validating `PATCH` payloads.

:::showcase action-edit

## Usage {#usage}

```go check="NewTable,NewTextColumn,NewMoneyColumn,Column,Label,Sortable,EditAction"
tinoleaf.NewTable().
	Column(tinoleaf.NewTextColumn(&p.Name).Label("Product").Sortable()).
	Column(tinoleaf.NewMoneyColumn(&p.Price).Label("Price").Sortable()).
	EditAction()
```

## Options {#options}

### `Table.EditAction` {#table-edit-action}

Appends `schema.RowAction{Type: schema.RowActionEdit}` to `*tinoleaf.Table`.

```go check="NewTable,EditAction"
tinoleaf.NewTable().EditAction()
```

### `Resource.CanUpdate` and `Resource.CanView` {#can-update}

`CanUpdate(record)` returns an `auth.Ability[U]` setting `_can.update` on each projected row and guarding `PATCH {path}/_records/{resource}/{key}` with `403` before input validation runs. Opening `{path}/{slug}/{key}/edit` loads the record through `Query(ctx, user)` and verifies `CanView(record)`.

```go check="CanUpdate"
CanUpdate: func(record *models.Product) auth.Ability[models.User] {
	return policies.CanUpdateProduct(record)
},
```

### `Resource.Update` and `tinoleaf.UpdateWith` {#update-with}

`tinoleaf.UpdateWith` validates partial payloads (`validation.Sometimes`) into a typed struct and executes inside `db.Transaction`. If the saved record falls outside `Resource.Query(ctx, user)`, Tinoleaf rolls back the transaction and responds with `403`.

```go check="UpdateWith"
Update: tinoleaf.UpdateWith(func(ctx context.Context, user *models.User, record *models.Product, in UpdateProductInput) error {
	if val, ok := in.Price.Get(); ok {
		record.Price = val
	}
	return model.Save(ctx, record)
}),
```

## Testing {#testing}

```go check="ActingAs,Get,PatchJSON,AssertOK,AssertForbidden"
client.ActingAs(adminUser).Get("/admin/_rows/products").AssertOK()

client.ActingAs(viewerUser).
	PatchJSON("/admin/_records/products/1", map[string]any{"price": 120000}).
	AssertForbidden()
```

:::cards
- actions/delete-action | DeleteAction | Single-record delete action with a confirmation dialog.
- resources/create-and-edit-pages | Create and edit pages | How `UpdateWith`, relationship checks, and post-write scope guards work.
:::
