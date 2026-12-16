---
title: Select
navTitle: Select
groupTitle: Fields
description: Static dropdown, remote belongs_to Combobox, or server-computed dynamic choices (OptionsUsing / DependsOn) in Go.
order: 40.3
---

`tinoleaf.NewSelect` operates in three modes: with chained `.Option(value, label)` calls, the renderer draws a static dropdown; with `.Relationship(func(c *models.Category) *string { return &c.Name })`, the renderer draws a searchable `Combobox` backed by `GET {path}/_options/{resource}/{field}` (up to 50 choices scoped through the target resource's `Query` and `CanViewAny`); with `.OptionsUsing(..)`, the server computes choices via `POST {path}/_options/{resource}/{field_path}` from the current form state (up to 200 choices) and re-validates submitted values on save.

:::showcase field-select

## Usage {#usage}

```go check="NewSelect,Label,Option,Default,Required,Relationship,Searchable"
status := tinoleaf.NewSelect(&o.Status).
	Label("Status").
	Option("new", "Pending").
	Option("ship", "Shipping").
	Option("paid", "Paid").
	Option("cancel", "Cancelled").
	Default("new").
	Required()

category := tinoleaf.NewSelect(&p.CategoryID).
	Label("Category").
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable().
	Required()
```

## Options {#options}

### `NewSelect` {#new-select}

Creates a select field bound to a status field or foreign-key field pointer.

```go check="NewSelect"
tinoleaf.NewSelect(&p.CategoryID)
```

### `Option` {#option}

Appends one static `(value, label)` pair directly to `_schema`.

```go check="NewSelect,Option"
tinoleaf.NewSelect(&o.Status).Option("new", "Pending").Option("paid", "Paid")
```

### `Relationship` {#relationship}

Binds a foreign key to the target model's title field via a Go 1.27 generic method. Boot validation requires the target model's resource to be registered in the same panel, and writes reject out-of-scope foreign keys with `422`.

```go check="NewSelect,Relationship"
tinoleaf.NewSelect(&p.CategoryID).Relationship(func(c *models.Category) *string { return &c.Name })
```

### `OptionsUsing` and `DependsOn` {#options-using}

Computes dynamic choices on the server from the current form or action dialog state. Available on non-relationship `Select` fields (`NewSelect` and `NewInputSelect`).

```go check="NewSelect,OptionsUsing,OptionsContext,Choice,DependsOn,Searchable"
tinoleaf.NewSelect(&p.SubState).
	Label("Sub-state").
	Searchable().
	OptionsUsing(func(ctx context.Context, oc *tinoleaf.OptionsContext[models.User]) ([]schema.Choice, error) {
		return []schema.Choice{{Value: "ready", Label: "Ready"}}, nil
	}).
	DependsOn("state")
```

- **`tinoleaf.OptionsContext[U]` fields:**
  - `User` (`*U`) and `Locale` (`tinoleaf.Locale`): the signed-in user and panel locale.
  - `Record` (`string`): key of the record being edited or acted on — populated only after the server verifies `CanUpdate` (edit form) or `CanRun` (single-record action); empty on create forms and non-record actions.
  - `Form` (`map[string]jsontext.Value`): current values of the entire form or dialog (client-sent during `POST _options` so use only for filtering; server-normalized when re-validating on save).
  - `Item` (`map[string]jsontext.Value`) and `ItemIndex` (`[]int`): enclosing Repeater item and its 0-based path up to 2 levels (such as `[1]` or `[1, 0]`); empty outside a Repeater.
  - `Q` (`string`): optional search text (≤ 100 chars). The server further filters choices by case- and Vietnamese-diacritic-insensitive substring match on `Label` and caps the response at `200` items. Callback errors are logged and return a generic `500` without leaking details.
- **`DependsOn(fields...)`:** names `1..=10` sibling fields in the same scope; when any of them changes, the renderer re-fetches `POST {path}/_options/{resource}/{field_path}`.
- **Where supported & boot checks:** supported in main resource forms, inside Repeater items (both levels), and in custom action dialogs; **not** supported in `RelationManager` forms. `tinoleaf.New` refuses to start if `OptionsUsing` is combined with `Relationship` or static `Option`, if `DependsOn` is set without `OptionsUsing`, targets itself, duplicates a name, exceeds 10 fields, references a field outside the same scope, or uses a mismatched user type `U`.
- **Re-validation on save:** on `POST`/`PATCH _records` (main form and Repeater items) and `POST _action` dialogs, every visible, unlocked `OptionsUsing` field with a non-empty value re-runs the callback with normalized `Form`, `Item`/`ItemIndex`, verified `Record`, and empty `Q`. A value outside the returned list returns `422` at the field's path (such as `option_groups.1.show_if_value`); empty values are left to `Required`.

Real-world Shop Go example (`option_groups` on `Products`):

{{go-snippet:product-dependent-options}}

### `Searchable` {#searchable}

Enables remote query filtering (`?q=` for `Relationship`, or `q` in the `POST _options` body for `OptionsUsing`).

```go check="NewSelect,Relationship,Searchable"
tinoleaf.NewSelect(&p.CategoryID).
	Relationship(func(c *models.Category) *string { return &c.Name }).
	Searchable()
```

### `Default` {#default}

Pre-selects a string option value on `{path}/{slug}/create`.

```go check="NewSelect,Default"
tinoleaf.NewSelect(&o.Status).Default("new")
```

### `Label`, `Required`, `Disabled`, `Hint`, `Placeholder`, `ColumnSpanFull` {#common}

Supports every shared Tinoleaf Go form field modifier.

```go check="NewSelect,Label,Required,Disabled,Hint,Placeholder,ColumnSpanFull"
tinoleaf.NewSelect(&p.CategoryID).
	Label("Product category").
	Placeholder("Choose a category").
	Hint("Shows only categories visible to your account.").
	Required().
	ColumnSpanFull()
```

## Testing {#testing}

```go check="ActingAs,Get,AssertOK"
client.ActingAs(adminUser).
	Get("/admin/_options/products/category_id?q=banh").
	AssertOK()
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip strip, and relationship filter for Go list tables.
- resources/scoping | Row scoping | How foreign-key writes are checked against the target resource's `Query`.
:::
