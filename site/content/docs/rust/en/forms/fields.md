---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all thirteen typed Rust form field builders, their model column value bounds, shared options, and scoped relationship selects.
order: 42
---

Tinoleaf ships thirteen typed field builders in `tinoleaf::prelude::*`. Every builder accepts `Option<T>` columns wherever `T` is accepted.

## Field builders and value bounds {#field-builders}

| Builder | Column bound | Specific methods |
| --- | --- | --- |
| `TextInput` | `TextValue` (`String`) | `.email()`, `.tel()`, `.url()`, `.max_length(u32)`, `.mono()`, `.suffix(..)`, `.default(..)` |
| `Textarea` | `TextValue` (`String`) | `.rows(u8)`, `.max_length(u32)`, `.default(..)` |
| `MoneyInput` | `IntegerValue` (`i64`, `i32`, `u64`…) | `.currency("VND")`, `.decimals(u8)`, `.min(i64)` (default `0`), `.max(i64)`, `.default(i64)` |
| `NumberInput` | `NumberValue` (integers, `f32`, `f64`) | `.min(..)`, `.max(..)`, `.step(..)`, `.suffix(..)`, `.default(..)` |
| `Select` | Any column `T` | `.options([(val, label)])`, `.relationship(Related::title)`, `.searchable()`, `.default(..)` |
| `MultiSelect` | `StringListValue` (`Vec<String>`, `Json<Vec<String>>`), or a join table: `MultiSelect::belongs_to_many("tag_ids", Model::tags, Related::title)` | `.options([(val, label)])`, `.relationship(Related::title)`, `.searchable()`, `.min_items(..)`, `.max_items(..)`, `.default(..)` |
| `CheckboxList` | `StringListValue` (`Vec<String>`, `Json<Vec<String>>`) | `.options(..)`, `.options_with_description(..)`, `.columns(1..=3)`, `.bulk_toggleable()`, `.min_items(..)`, `.max_items(..)`, `.default(..)` |
| `Radio` | Any column `T` | `.options(..)`, `.options_with_description(..)`, `.cards()`, `.default(..)` |
| `TagsInput` | `StringListValue` (`Vec<String>`, `Json<Vec<String>>`) | `.suggestions(..)`, `.max_items(..)`, `.max_tag_length(..)`, `.default(..)` |
| `Toggle` | `BoolValue` (`bool`) | `.default(bool)` |
| `DatePicker` | `DateValue` (`civil::Date`) | Exchanges `YYYY-MM-DD` strings |
| `DateTimePicker` | `DateTimeValue` (`Timestamp`) | Exchanges RFC 3339 timestamps in the panel's time zone |
| `FileUpload` | `Option<String>` or `Json<Vec<String>>` | `.image()`, `.multiple()`, `.max_files(..)`, `.max_kb(..)`, `.accepted_types(..)`, `.disk(..)`, `.directory(..)` |

## Shared options on every field {#shared-options}

Every field builder provides six common configuration methods:

- `.label("...")` — overrides the label derived from the column name (`category_id` defaults to `"Category"`).
- `.required()` — marks the field required in the UI (keep aligned with `#[validate(required)]` on your input struct).
- `.disabled()` — displays the value read-only in the form.
- `.hint("...")` — helper copy rendered beneath the control.
- `.placeholder("...")` — placeholder text inside empty inputs and selects.
- `.column_span_full()` — spans the full width of a two-column form.

## Static and relationship `Select` fields {#select-fields}

`Select` supports either fixed `(value, label)` pairs or live `belongs_to` lookups against another registered resource:

```rust check="Select,options,relationship,searchable,hint"
Select::make(Order::status)
    .label("Trạng thái")
    .options([("new", "Chờ xử lý"), ("paid", "Đã thanh toán")])
    .required();

Select::make(Order::customer_id)
    .label("Khách")
    .relationship(Customer::name)
    .searchable()
    .hint("Để trống nếu là khách vãng lai.");
```

When `.relationship(Customer::name)` is used (without static `options`), the renderer fetches up to 50 matching choices from `GET {path}/_options/{resource}/{field}?q=...`, filtered by both the caller's form permission (`can_create` or `can_update`) and the target resource's `can_view_any` + `query(user)`.

:::cards
- forms/validation | Validation | Validate submitted field values and relationship IDs on the server.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `MoneyInput` and RFC 3339 timestamps.
:::
