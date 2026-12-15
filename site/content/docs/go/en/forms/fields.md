---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all thirteen typed Go form field builders, their generic value constraints, shared options, and scoped relationship selects.
order: 42
---

Tinoleaf for Go provides thirteen generic field constructors. Nullable pointer fields (`*string`, `*int64`, `*bool`, `*date.Date`, `*time.Time`, `*[]string`, `*db.JSON[[]string]`) satisfy the same generic constraints as value fields.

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

## Shared options on every field {#shared-options}

Every field builder supports six common methods:

- `.Label("...")` — overrides the label derived from the column name (`category_id` defaults to `"Category"`).
- `.Required()` — marks the field required in the UI (keep aligned with `rule.Required` in `Rules()`).
- `.Disabled()` — displays the value read-only in the form.
- `.Hint("...")` — helper copy rendered beneath the control.
- `.Placeholder("...")` — placeholder text inside empty inputs and selects.
- `.ColumnSpanFull()` — stretches across both columns of a two-column form.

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
- forms/validation | Validation | Validate submitted field values and relationship IDs with `validation.For`.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `NewMoneyInput` and RFC 3339 timestamps.
:::
