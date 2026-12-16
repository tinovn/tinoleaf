---
title: Repeater
navTitle: Repeater
groupTitle: Fields
description: Structured list field NewRepeater and NewUntypedRepeater in Go — up to 2 nested levels, server-owned lock_field, WhenUntyped* conditions, and eight server-side write rules.
order: 40.87
---

`tinoleaf.NewRepeater` edits a repeatable list of structured items inside resource forms and relation manager forms (up to **2 nested levels** via `tinoleaf.NewUntypedRepeater`). Items are stored as a JSON array in a JSON column on the model.

## Real-world `Products` example {#shop-example}

The Go Shop demo uses `NewRepeater(&p.OptionGroups)` for product option groups (2 levels: option groups → option values) with a server-owned `locked` flag, conditional `VisibleWhen`, and conditional `DisabledWhen`:

{{go-snippet:product-option-groups}}

## Supported column types {#supported-column-types}

`tinoleaf.NewRepeater(&m.Col)` accepts only JSON value columns (verified at boot by `tinoleaf.New`):

- `json.RawMessage` and `*json.RawMessage`
- `jsontext.Value` and `*jsontext.Value`
- `db.JSON[T]` and `*db.JSON[T]` (for example `*db.JSON[json.RawMessage]` or `*db.JSON[[]OptionGroup]`)

Plain string columns (`string`, `*string`) are rejected at startup — use a real JSON column.

## Builder methods {#options}

| Method | Default | Purpose |
| --- | --- | --- |
| `.Field(field)` | Required (`1..=30`) | Appends an untyped sub-field (`NewInput*` or `NewUntypedRepeater`) |
| `.AddLabel("...")` | UI default | Label of the button that appends a new item |
| `.ItemKey("code")` | Unset | App-assigned string key used to match existing items on update |
| `.ItemLabel("name")` | Unset | Non-repeater sub-field name displayed as the item heading |
| `.LockField("locked")` | Unset | Server-owned boolean flag; items with `true` cannot be removed; needs `ItemKey` |
| `.Reorderable(bool)` | `true` | Enables or disables drag-and-drop and move buttons between items |
| `.Collapsible(bool)` | `false` | Allows collapsing and expanding individual items |
| `.Cloneable(bool)` | `false` | Allows cloning an item (cloned items drop `item_key`) |
| `.MinItems(n)` | Unset (`0..=200`) | Minimum item count on save (`.Required()` requires at least `1`) |
| `.MaxItems(n)` | Server cap `200` | Maximum item count on save (`1..=200`) |
| `.Columns(n)` | `1` | Grid columns (`1..=4`) for sub-fields inside each item |
| `.Default(items...)` | Empty | Initial `schema.RepeaterItem` list on create forms |

`Repeater` supports the shared options `.Label(..)`, `.Required()`, `.Disabled()`, `.DisabledWhen(..)`, `.VisibleWhen(..)`, `.Hint(..)`, `.ColumnSpan(..)`, and `.ColumnSpanFull()`. It does not have `.Placeholder(..)`.

## Sub-fields and untyped conditions {#sub-fields}

Inside `NewRepeater`, every sub-field must use an untyped constructor: `NewInputText`, `NewInputTextarea`, `NewInputSelect` (static `.Option(..)` or server-computed `.OptionsUsing(..)`), `NewInputRadio`, `NewInputToggle`, `NewInputNumber`, `NewInputMoney`, `NewInputDatePicker`, `NewInputDateTimePicker`, `NewInputMultiSelect` (static or `.OptionsUsing(..)`), `NewInputCheckboxList`, `NewInputTags`, or `NewUntypedRepeater` (level 2).

Use the `WhenUntyped*` helpers for `.VisibleWhen(..)` and `.DisabledWhen(..)` targeting sibling sub-fields in the same item, or targeting `ItemKey` (string) and `LockField` (bool):

```go check="NewUntypedRepeater,Label,VisibleWhen,WhenUntypedIn,ItemKey,LockField,Field,NewInputText,DisabledWhen,WhenUntypedEq,Required,MaxLength"
tinoleaf.NewUntypedRepeater("values").
	Label("Option values").
	VisibleWhen(tinoleaf.WhenUntypedIn("display", "buttons", "dropdown")).
	ItemKey("code").
	LockField("locked").
	Field(
		tinoleaf.NewInputText("label", "Label").
			Required().
			MaxLength(40).
			DisabledWhen(tinoleaf.WhenUntypedEq("locked", true)),
	)
```

## Dependent choices inside items {#dependent-choices}

`NewInputSelect` and `NewInputMultiSelect` sub-fields inside a Repeater (both levels, on main resource forms — not in `RelationManager` forms) support `.OptionsUsing(..)` and `.DependsOn(..)`. When a sibling dependency changes, the renderer posts to `POST {path}/_options/{resource}/{field_path}` using a dotted path without indexes (such as `option_groups.show_if_value`), sending `Form`, `Item`, and `ItemIndex` (`[1]` or `[1, 0]`). On save, the server re-runs the callback for every visible, unlocked item and rejects disallowed values with `422` at the exact item path (such as `option_groups.1.show_if_value`).

{{go-snippet:product-dependent-options}}

## Boot checks {#boot-checks}

`tinoleaf.New` refuses to start with an actionable error if:

- A `Repeater` is placed inside a custom action dialog (only resource and relation manager forms support it).
- Nesting exceeds 2 levels (a level-2 `Repeater` contains another `Repeater`).
- Sub-field count is outside `1..=30`, sub-field names duplicate, or a sub-field collides with `ItemKey` / `LockField`.
- A forbidden sub-field is used: `NewFileUpload`, `NewInputJSON`, or a relationship `Select`/`MultiSelect` / `NewMultiSelectRelation`.
- `ItemLabel` does not name a non-repeater sub-field; `MinItems > MaxItems`; or a numeric `ColumnSpan` exceeds the repeater's `Columns`.

## Eight server-side write rules {#server-rules}

Before running `ValidateInto` and the app's `Create`/`Update` handler, the server normalizes each nesting level recursively (returning `422` at dotted paths such as `option_groups.1.values.0.label` in `Panel.Locale`):

1. **Shape:** the value must be an array of objects or `null` (`null` = empty array); unknown keys are stripped; every cell must match its sub-field kind.
2. **Count:** enforces `MaxItems` (default cap `200`), `MinItems`, and `Required` (`>= 1`).
3. **Item key (`ItemKey`):** on update, keys matching a stored item at the same level and under the same parent identify existing items; unmatched keys are dropped so the item becomes new; duplicate keys return `422` at `items.{i}`; create drops every key; new items are saved **without a key** so the app assigns keys explicitly.
4. **Server-owned lock (`LockField`):** existing items keep their stored bool (`false` when missing); new items get `false`; client-supplied values are always ignored.
5. **Locked removal guard:** on update, every stored item with `LockField == true` or containing a locked descendant must remain under the same parent by `ItemKey`; removing or hiding it returns `422` (`"«{label}» is locked and cannot be removed."`).
6. **Hidden and locked sub-fields:** `VisibleWhen` is evaluated in dependency order (hidden sub-fields become `null` and are **omitted** from the saved item), followed by `Disabled`/`DisabledWhen` (existing items keep their stored sub-value; new items use `.Default(..)` or omit).
7. **Visible sub-field validation:** validates `Required`, Unicode `MaxLength`, static options, numeric/money `Min`/`Max`, `date`/`datetime` formats, tag limits, and nested repeaters recursively.
8. **Hand-off to app input:** the normalized JSON array is passed into `CreateInput` / `UpdateInput` (`*json.RawMessage`, `validation.Sometimes[*json.RawMessage]`, `[]map[string]any`, or a typed struct slice).

## Assigning keys to new items in `Create` / `Update` {#assigning-keys}

Tinoleaf never generates `ItemKey` values automatically; assign incremental codes (such as `g_<n>` / `v_<n>`) inside your save handlers so key formats stay under application control:

{{go-snippet:product-option-group-codes}}

## Displaying on view pages {#view-page}

There is no dedicated repeater entry. To display a `NewRepeater` column on a view page (`Infolist`), use `tinoleaf.NewJSONEntry(&p.OptionGroups)` — the server renders a 2-space indented JSON block.

:::cards
- forms/fields | Fields | Review all fifteen field builders, `VisibleWhen`, `DisabledWhen`, and `WhenUntyped*`.
- forms/json-input | JsonInput & JsonEntry | Use `NewJSONEntry` to render JSON or Repeater columns on infolists.
:::
