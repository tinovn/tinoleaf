---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all fourteen typed Rust form field builders, their model column value bounds, shared options, conditional disabled_when locking, and scoped relationship selects.
order: 42
---

Tinoleaf ships fourteen typed field builders in `tinoleaf::prelude::*`. Every builder accepts `Option<T>` columns wherever `T` is accepted.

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
| `JsonInput` | `JsonValue` (`serde_json::Value`, `String`, `laravel::db::Json<T>` and `Option<...>`) | `.rows(4..=30)`, `.default(..)` |

## Shared options on every field {#shared-options}

Every field builder provides seven common configuration methods:

- `.label("...")` — overrides the label derived from the column name (`category_id` defaults to `"Category"`).
- `.required()` — marks the field required in the UI (keep aligned with `#[validate(required)]` on your input struct).
- `.disabled()` — displays the value read-only in the form.
- `.disabled_when(When<M>)` — conditionally locks the field based on another field in the same form (see below).
- `.hint("...")` — helper copy rendered beneath the control.
- `.placeholder("...")` — placeholder text inside empty inputs and selects.
- `.column_span_full()` — spans the full width of a multi-column form.

## Conditional field locking (`disabled_when`) {#disabled-when}

Attach `.disabled_when(When::...)` to disable an input in the browser and **ignore submitted values on the server** whenever the condition evaluates to `true`:

{{snippet:product-disabled-when}}

A field marked `.disabled()` is always locked the same way: the server never writes a value sent for it.

### `When` operators {#when-operators}

| Schema op | Rust helper | Supported target field types | Comparison value type |
| --- | --- | --- | --- |
| `eq` | `When::eq(col, val)` | Single-value fields (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) | `toggle` → `bool`, `number`/`money` → number, others → string |
| `neq` | `When::neq(col, val)` | Single-value fields | Same as `eq` |
| `in` | `When::is_in(col, [..])` | Single-value fields | Non-empty list matching the target column type |
| `not_in` | `When::not_in(col, [..])` | Single-value fields | Non-empty list matching the target column type |
| `filled` | `When::filled(col)` | Any field type | No value (non-`null`, non-`""`, non-empty list) |
| `blank` | `When::blank(col)` | Any field type | No value (`null`, `""`, or empty list) |

### Boot checks and 0.2.1 limitations {#disabled-when-limits}

`Panel::check` validates every `disabled_when` rule at startup and stops boot with a fix-it error when violated:

- The target column must exist in the **same form** (across any section or tab), cannot reference itself, and cannot itself declare `disabled_when` (chaining is not supported).
- For `eq`, `neq`, `is_in`, and `not_in`: the target must be a single-value field, values must match the target type, and when the target is a `Select` or `Radio` with static `.options(..)`, every value must belong to those options.
- In `0.2.1`, `.disabled_when(..)` is **not yet supported** on `FileUpload`, on `MultiSelect::belongs_to_many`, in custom action dialogs, or in relation manager forms.

### Required input types (`CreateInput`, `UpdateInput`, and `update`) {#disabled-when-inputs}

On save (`POST` create or `PATCH` update), the server builds the merged state from the stored record (on update) or field `.default(..)` values (on create), overlays submitted values for fields that are not statically `.disabled()`, and evaluates `disabled_when` against that merged state. Whenever a condition holds, the server **drops the submitted value** for the locked field: updates omit it so the stored value is preserved; creates substitute the field's `.default(..)` or omit it.

Because locked fields may be stripped before validation, `CreateInput` and `UpdateInput` for any `disabled_when` field **must accept an absent value** (`Option<T>` on `CreateInput`, `Sometimes<Option<T>>` or `Sometimes<T>` on `UpdateInput`), and `Resource::update` must write only fields that are `Sometimes::Present` so locked fields keep their stored values:

{{snippet:product-update-input}}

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
- forms/json-input | JsonInput & JsonEntry | Edit and view JSON columns with syntax validation, 65536-byte cap, and 2-space pretty formatting.
- forms/validation | Validation | Validate submitted field values and relationship IDs on the server.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `MoneyInput` and RFC 3339 timestamps.
:::
