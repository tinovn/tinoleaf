---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all fourteen typed Go form field builders, their generic value constraints, shared options, conditional DisabledWhen locking, and scoped relationship selects.
order: 42
---

Tinoleaf for Go provides fourteen generic field constructors. Nullable pointer fields (`*string`, `*int64`, `*bool`, `*date.Date`, `*time.Time`, `*[]string`, `*db.JSON[[]string]`, `*json.RawMessage`, `*db.JSON[json.RawMessage]`) satisfy the same generic constraints as value fields.

## Field constructors and generic bounds {#field-builders}

| Constructor | Generic bound | Specific methods |
| --- | --- | --- |
| `NewTextInput(&p.Name)` | `TextValue` (`string`, `*string`) | `.Email()`, `.Tel()`, `.URL()`, `.MaxLength(uint32)`, `.Mono()`, `.Suffix(..)`, `.Default(string)` |
| `NewTextarea(&p.Description)` | `TextValue` (`string`, `*string`) | `.Rows(uint8)`, `.MaxLength(uint32)`, `.Default(string)` |
| `NewMoneyInput(&p.Price)` | `IntegerValue` (Go integers & pointers) | `.Currency("VND")`, `.Decimals(uint8)`, `.Min(int64)` (default `0`), `.Max(int64)`, `.Default(int64)` |
| `NewNumberInput(&p.Stock)` | `NumberValue` (integers, `float32`, `float64`) | `.Min(..)`, `.Max(..)`, `.Step(..)`, `.Suffix(..)`, `.Default(..)` |
| `NewSelect(&p.CategoryID)` | Any field `*T` | `.Option(val, label)`, `.Relationship(func(*R) *V)`, `.Searchable()`, `.Default(string)` |
| `NewMultiSelect(&p.Allergens)` | `StringListValue` (`[]string`, `db.JSON[[]string]`), or a join table: `NewMultiSelectRelation("tag_ids", "tags", title)` | `.Option(..)`, `.Options(..)`, `.Relationship(..)`, `.Searchable()`, `.MinItems(..)`, `.MaxItems(..)`, `.Default(..)` |
| `NewCheckboxList(&p.Channels)` | `StringListValue` (`[]string`, `db.JSON[[]string]`) | `.Option(..)`, `.OptionWithDescription(..)`, `.Columns(1..=3)`, `.BulkToggleable()`, `.MinItems(..)`, `.MaxItems(..)`, `.Default(..)` |
| `NewRadio(&c.Tier)` | Any field `*T` | `.Option(..)`, `.OptionWithDescription(..)`, `.Cards()`, `.Default(string)` |
| `NewTagsInput(&p.Options)` | `StringListValue` (`[]string`, `db.JSON[[]string]`) | `.Suggestions(..)`, `.MaxItems(..)`, `.MaxTagLength(..)`, `.Default(..)` |
| `NewToggle(&p.IsVisible)` | `BoolValue` (`bool`, `*bool`) | `.Default(bool)` |
| `NewDatePicker(&o.DueOn)` | `DateValue` (`date.Date`, `*date.Date`) | Exchanges `YYYY-MM-DD` strings |
| `NewDateTimePicker(&o.PlacedAt)` | `DateTimeValue` (`time.Time`, `*time.Time`) | Exchanges RFC 3339 timestamps in the panel's time zone |
| `NewFileUpload(&p.ImagePath)` | `TextValue` or `StringListValue` | `.Image()`, `.Multiple()`, `.MaxFiles(..)`, `.MaxKB(..)`, `.AcceptedTypes(..)`, `.Disk(..)`, `.Directory(..)` |
| `NewJSONInput(&p.Specs)` | `string`, `*string`, `json.RawMessage`, `*json.RawMessage`, `db.JSON[T]`, `*db.JSON[T]` | `.Rows(4..=30)`, `.Default(string)` |

## Shared options on every field {#shared-options}

Every field builder supports seven common methods:

- `.Label("...")` — overrides the label derived from the column name (`category_id` defaults to `"Category"`).
- `.Required()` — marks the field required in the UI (keep aligned with `rule.Required` in `Rules()`).
- `.Disabled()` — displays the value read-only in the form.
- `.DisabledWhen(Condition)` — conditionally locks the field based on another field in the same form (see below).
- `.Hint("...")` — helper copy rendered beneath the control.
- `.Placeholder("...")` — placeholder text inside empty inputs and selects.
- `.ColumnSpanFull()` — stretches across all columns of a multi-column form.

## Conditional field locking (`DisabledWhen`) {#disabled-when}

Attach `.DisabledWhen(tinoleaf.When...)` to disable an input in the browser and **ignore submitted values on the server** whenever the condition evaluates to `true`:

{{go-snippet:product-disabled-when}}

A field marked `.Disabled()` is always locked the same way: the server never writes a value sent for it.

### Condition operators {#when-operators}

| Schema op | Go helper | Supported target field types | Comparison value type |
| --- | --- | --- | --- |
| `eq` | `tinoleaf.WhenEq(&m.Col, val)` | Single-value fields (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) | `toggle` → `bool`, `number`/`money` → number, others → string |
| `neq` | `tinoleaf.WhenNeq(&m.Col, val)` | Single-value fields | Same as `WhenEq` |
| `in` | `tinoleaf.WhenIn(&m.Col, v1, v2...)` | Single-value fields | Non-empty list matching the target field type |
| `not_in` | `tinoleaf.WhenNotIn(&m.Col, v1, v2...)` | Single-value fields | Non-empty list matching the target field type |
| `filled` | `tinoleaf.WhenFilled(&m.Col)` | Any field type | No value (non-`null`, non-`""`, non-empty list) |
| `blank` | `tinoleaf.WhenBlank(&m.Col)` | Any field type | No value (`null`, `""`, or empty list) |

### Boot checks and 0.2.1 limitations {#disabled-when-limits}

`tinoleaf.New` validates every `DisabledWhen` rule at startup and stops boot with a fix-it error when violated:

- The target field must exist in the **same form** (across any section or tab), cannot reference itself, and cannot itself declare `DisabledWhen` (chaining is not supported).
- For `WhenEq`, `WhenNeq`, `WhenIn`, and `WhenNotIn`: the target must be a single-value field, values must match the target type, and when the target is a `Select` or `Radio` with static `.Option(..)`, every value must belong to those options.
- In `0.2.1`, `.DisabledWhen(..)` is **not yet supported** on `NewFileUpload`, on `NewMultiSelectRelation`, in custom action dialogs, or in relation manager forms.

### Required input types (`CreateInput`, `UpdateInput`, and `Update`) {#disabled-when-inputs}

On save (`POST` create or `PATCH` update), the server builds the merged state from the stored record (on update) or field `.Default(..)` values (on create), overlays submitted values for fields that are not statically `.Disabled()`, and evaluates `DisabledWhen` against that merged state. Whenever a condition holds, the server **drops the submitted value** for the locked field: updates omit it so the stored value is preserved; creates substitute the field's `.Default(..)` or omit it.

Because locked fields may be stripped before validation, your create and update input structs for any `DisabledWhen` field **must accept an absent value** (`*T` or `validation.Sometimes[T]` on create, `validation.Sometimes[*T]` or `validation.Sometimes[T]` on update), and `Update` must write only present fields (passing `validation.Sometimes` values into `db.Values` or checking `.Get()`) so locked fields keep their stored values:

{{go-snippet:product-update-input}}

## Static and relationship `NewSelect` fields {#select-fields}

`NewSelect` accepts either chained `.Option(value, label)` calls or a Go 1.27 generic `.Relationship` closure pointing to a related model's title field:

```go check="NewSelect,Option,Relationship,Searchable,Hint"
tinoleaf.NewSelect(&o.Status).
	Label("Trạng thái").
	Option("new", "Chờ xử lý").
	Option("paid", "Đã thanh toán").
	Required()

tinoleaf.NewSelect(&o.CustomerID).
	Label("Khách").
	Relationship(func(c *models.Customer) *string { return &c.Name }).
	Searchable().
	Hint("Để trống nếu là khách vãng lai.")
```

When `.Relationship(..)` is set, the renderer loads up to 50 choices from `GET {path}/_options/{resource}/{field}?q=...`, filtered by both the caller's form permission (`CanCreate` or `CanUpdate`) and the target resource's `CanViewAny` + `Query(ctx, user)`.

:::cards
- forms/json-input | JsonInput & JsonEntry | Edit and view JSON columns with syntax validation, 65536-byte cap, and 2-space pretty formatting.
- forms/validation | Validation | Validate submitted field values and relationship IDs with `validation.For`.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `NewMoneyInput` and RFC 3339 timestamps.
:::
