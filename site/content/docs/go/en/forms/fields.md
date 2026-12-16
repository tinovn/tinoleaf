---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all fifteen typed Go form field builders, their generic value constraints, shared options, conditional VisibleWhen and DisabledWhen rules, WhenUntyped* helpers, and scoped relationship selects.
order: 42
---

Tinoleaf for Go provides fifteen generic field constructors. Nullable pointer fields (`*string`, `*int64`, `*bool`, `*date.Date`, `*time.Time`, `*[]string`, `*db.JSON[[]string]`, `*json.RawMessage`, `*db.JSON[json.RawMessage]`) satisfy the same generic constraints as value fields.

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
| `NewRepeater(&p.OptionGroups)` | JSON value column (`json.RawMessage`, `jsontext.Value`, `db.JSON[T]`; string rejected); level 2 uses `NewUntypedRepeater("values")` | `.Field(..)`, `.AddLabel(..)`, `.ItemKey(..)`, `.ItemLabel(..)`, `.LockField(..)`, `.Reorderable(..)`, `.Collapsible(..)`, `.Cloneable(..)`, `.MinItems(..)`, `.MaxItems(..)`, `.Columns(..)`, `.Default(..)` |

## Shared options on every field {#shared-options}

Every field builder supports these common configuration methods (`NewRepeater` omits `.Placeholder`):

- `.Label("...")` — overrides the label derived from the column name (`category_id` defaults to `"Category"`).
- `.Required()` — marks the field required in the UI (keep aligned with `rule.Required` in `Rules()`).
- `.Disabled()` — displays the value read-only in the form.
- `.DisabledWhen(Condition)` — conditionally locks the field based on another field in the same scope (see below).
- `.VisibleWhen(Condition)` — shows the field only when the condition holds; hidden fields are ignored on save and evaluate as `null` for dependent conditions.
- `.Hint("...")` — helper copy rendered beneath the control.
- `.Placeholder("...")` — placeholder text inside empty inputs and selects (not on `NewRepeater`).
- `.ColumnSpan(1..4)` and `.ColumnSpanFull()` — spans specific columns or the full row of a multi-column form.

## Conditional visibility and locking (`VisibleWhen` & `DisabledWhen`) {#disabled-when}

Attach `.VisibleWhen(tinoleaf.When...)` to hide a field completely when the condition is `false` (the renderer skips drawing and `required` validation, and the server ignores submitted values just like locked fields):

{{go-snippet:product-hidden-reason}}

Attach `.DisabledWhen(tinoleaf.When...)` to disable an input in the browser while keeping it visible and **ignore submitted values on the server** whenever the condition evaluates to `true`:

{{go-snippet:product-disabled-when}}

A field marked `.Disabled()` is always locked the same way: the server never writes a value sent for it.

### Condition operators (typed and untyped) {#when-operators}

Use typed `When*` helpers with model field pointers in resource and relation manager forms; use `WhenUntyped*` helpers inside `Repeater` items (including string `ItemKey` and bool `LockField`) and inside custom action dialogs:

| Schema op | Typed helper (`&m.Col`) | Untyped helper (`"field"`) | Supported target field types | Comparison value type |
| --- | --- | --- | --- | --- |
| `eq` | `tinoleaf.WhenEq(&m.Col, val)` | `tinoleaf.WhenUntypedEq("f", val)` | Single-value fields (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) or `ItemKey`/`LockField` | `toggle`/`LockField` → `bool`, `number`/`money` → number, others → string |
| `neq` | `tinoleaf.WhenNeq(&m.Col, val)` | `tinoleaf.WhenUntypedNeq("f", val)` | Single-value fields | Same as `WhenEq` |
| `in` | `tinoleaf.WhenIn(&m.Col, v1, v2...)` | `tinoleaf.WhenUntypedIn("f", v1, v2...)` | Single-value fields | Non-empty list (1..50) matching target type |
| `not_in` | `tinoleaf.WhenNotIn(&m.Col, v1, v2...)` | `tinoleaf.WhenUntypedNotIn("f", v1, v2...)` | Single-value fields | Non-empty list (1..50) matching target type |
| `filled` | `tinoleaf.WhenFilled(&m.Col)` | `tinoleaf.WhenUntypedFilled("f")` | Any field type | No value (non-`null`, non-`""`, non-empty list) |
| `blank` | `tinoleaf.WhenBlank(&m.Col)` | `tinoleaf.WhenUntypedBlank("f")` | Any field type | No value (`null`, `""`, or empty list) |

### Boot checks and evaluation order {#disabled-when-limits}

`tinoleaf.New` validates every `VisibleWhen` and `DisabledWhen` rule at startup and stops boot with a fix-it error when violated:

- **Same scope:** the target field must exist in the same resource form (across any section or tab), the same relation manager form, the same custom action dialog, or the same `Repeater` item (including `ItemKey` and `LockField`). Self-references are rejected.
- **Chaining:** `VisibleWhen` **supports acyclic chains** (for example `kind` hides `question_type` → `question_type` evaluates as `null` → `options` also hides); cycles fail boot. `DisabledWhen` keeps the no-chaining rule (targets cannot declare `DisabledWhen`) and is not supported on `NewFileUpload` or `NewMultiSelectRelation`.
- **Types and static options:** for `eq`, `neq`, `in`, and `not_in`, the target must be a single-value field, values must be finite and match the target type, and static `Select`/`Radio` targets reject values not listed in `.Option(..)`.

### Required input types (`CreateInput`, `UpdateInput`, and `Update`) {#disabled-when-inputs}

On save (`POST` or `PATCH` on resource forms, relation manager forms, and custom action dialogs), the server evaluates in fixed order: (1) merge stored values (on update) or `.Default(..)`/blank (on create and action dialogs), overlaid with submitted values for non-statically-disabled fields; (2) evaluate `VisibleWhen` in dependency order, turning hidden fields into `null`; (3) evaluate `DisabledWhen` on that state. Submitted values for hidden or locked fields are **dropped**: updates preserve stored values; creates and action dialogs substitute `.Default(..)` or omit; inside `Repeater` items, hidden sub-fields are omitted from the saved item.

Because hidden and locked fields may be stripped before validation, your create and update input structs for any `VisibleWhen` or `DisabledWhen` field **must accept an absent value** (`*T` or `validation.Sometimes[T]` on create, `validation.Sometimes[*T]` or `validation.Sometimes[T]` on update), and `Update` must write only present fields so stored values stay intact:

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
- forms/repeater | Repeater | Structured lists up to 2 levels deep, server-owned `lock_field`, and `WhenUntyped*` conditions.
- forms/json-input | JsonInput & JsonEntry | Edit and view JSON columns with syntax validation, 65536-byte cap, and 2-space pretty formatting.
- forms/validation | Validation | Validate submitted field values and relationship IDs with `validation.For`.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `NewMoneyInput` and RFC 3339 timestamps.
:::
