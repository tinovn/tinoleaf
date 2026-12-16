---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all fifteen typed Rust form field builders, their model column value bounds, shared options, conditional visible_when / disabled_when rules, and scoped relationship selects.
order: 42
---

Tinoleaf ships fifteen typed field builders in `tinoleaf::prelude::*`. Every builder accepts `Option<T>` columns wherever `T` is accepted.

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
| `Repeater` | `RepeaterValue` (`serde_json::Value`, `laravel::db::Json<T>` and `Option<...>`; no `String`) | `.field(..)`, `.add_label(..)`, `.item_key(..)`, `.item_label(..)`, `.lock_field(..)`, `.reorderable(bool)`, `.collapsible(bool)`, `.cloneable(bool)`, `.min_items(..)`, `.max_items(..)`, `.columns(1..=4)`, `.default(..)` |

## Shared options on every field {#shared-options}

Every field builder provides shared configuration methods (`Repeater` omits `.placeholder(..)`):

- `.label("...")` — overrides the label derived from the column name (`category_id` defaults to `"Category"`).
- `.required()` — marks the field required in the UI (keep aligned with `#[validate(required)]` on your input struct).
- `.disabled()` — displays the value read-only in the form.
- `.disabled_when(When<M>)` — conditionally locks the field based on another field in the same scope (see below).
- `.visible_when(When<M>)` — conditionally shows or hides the field based on another field in the same scope (see below).
- `.hint("...")` — helper copy rendered beneath the control.
- `.placeholder("...")` — placeholder text inside empty inputs and selects (not present on `Repeater`).
- `.column_span(1..=4)` / `.column_span_full()` — spans columns or the full width of a multi-column form.

## Conditional visibility and locking (`visible_when`, `disabled_when`) {#disabled-when}

Attach `.visible_when(When::...)` to hide a field in the browser whenever its condition is `false`, or `.disabled_when(When::...)` to lock it whenever its condition is `true`. In both cases the server **ignores submitted values** for hidden or locked fields (just like statically `.disabled()` fields):

{{snippet:product-hidden-reason}}

{{snippet:product-disabled-when}}

### `When` operators (typed and untyped) {#when-operators}

Inside resource forms and `RelationManager` forms, pass model columns to `When::eq`, `When::neq`, `When::is_in`, `When::not_in`, `When::filled`, or `When::blank`. Inside `Repeater` sub-fields and custom action dialogs (where fields are declared with `make_untyped`), use the matching untyped helpers:

| Schema op | Typed Rust helper | Untyped Rust helper | Supported target field types | Comparison value type |
| --- | --- | --- | --- | --- |
| `eq` | `When::eq(col, val)` | `When::eq_untyped(name, val)` | Single-value fields (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`), plus `item_key` (string) and `lock_field` (bool) inside a `Repeater` | `toggle` / `lock_field` → `bool`, `number`/`money` → number, others → string |
| `neq` | `When::neq(col, val)` | `When::neq_untyped(name, val)` | Same as `eq` | Same as `eq` |
| `in` | `When::is_in(col, [..])` | `When::is_in_untyped(name, [..])` | Same as `eq` | 1–50 values matching the target type |
| `not_in` | `When::not_in(col, [..])` | `When::not_in_untyped(name, [..])` | Same as `eq` | 1–50 values matching the target type |
| `filled` | `When::filled(col)` | `When::filled_untyped(name)` | Any field type | No value (non-`null`, non-`""`, non-empty list) |
| `blank` | `When::blank(col)` | `When::blank_untyped(name)` | Any field type | No value (`null`, `""`, or empty list) |

### Boot checks and evaluation order {#disabled-when-limits}

`Panel::check` validates every `visible_when` and `disabled_when` rule at startup across resource forms, `RelationManager` forms, custom action dialogs, and `Repeater` sub-field lists:

- The target must exist in the **same scope** (same form across sections/tabs, same relation form, same action dialog, or sibling fields / `item_key` / `lock_field` inside the same `Repeater`), and cannot target itself.
- **`visible_when` supports chaining** (such as `kind` → `question_type` → `options_hint`), as long as the edges form no cycle (`Panel::check` rejects cycles). **`disabled_when` does not chain** onto another `disabled_when` target.
- For `eq`, `neq`, `is_in`, and `not_in`: the target must be a single-value field, values must match the target type, and static `Select` / `Radio` targets require every value to belong to their `.options(..)`.
- `.disabled_when(..)` remains disallowed on `FileUpload` and `MultiSelect::belongs_to_many`.

### Server-side enforcement and required input types {#disabled-when-inputs}

On save (`POST` create, `PATCH` update, `RelationManager` writes, and custom action dialog submissions), the server evaluates conditions in a fixed order matching the browser:

1. **Merge state:** start from stored record values (on update) or field `.default(..)` values (on create and action dialogs), then overlay submitted values of fields that are not statically `.disabled()`.
2. **Evaluate `visible_when` in dependency order:** any field whose `visible_when` is `false` is hidden and treated as `null` when evaluating downstream `visible_when` and `disabled_when` rules.
3. **Evaluate `disabled_when`** on that state.

Submitted values for hidden or locked fields are dropped before validation: updates preserve stored values, creates and action dialogs fall back to `.default(..)` or empty, and inside a `Repeater` item hidden sub-fields are omitted from the saved object.

Because hidden or locked fields may be absent before validation, `CreateInput` and `UpdateInput` **must accept an absent value** (`Option<T>` on `CreateInput`, `Sometimes<Option<T>>` or `Sometimes<T>` on `UpdateInput`), and `Resource::update` must write only fields that are `Sometimes::Present`:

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
- forms/repeater | Repeater | Build 2-level repeatable sub-forms with server-owned keys and locked-item protection.
- forms/json-input | JsonInput & JsonEntry | Edit and view JSON columns with syntax validation, 65536-byte cap, and 2-space pretty formatting.
- forms/validation | Validation | Validate submitted field values and relationship IDs on the server.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `MoneyInput` and RFC 3339 timestamps.
:::
