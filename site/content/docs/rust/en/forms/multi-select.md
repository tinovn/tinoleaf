---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Fields
description: Multi-value picker backed by static options, server-computed dependent choices (options_using), or the records of another resource in Rust, with removable chips and accent-insensitive filtering.
order: 40.81
---

`MultiSelect` lets users pick multiple string values stored in a JSON column (`Json<Vec<String>>` or `Vec<String>`), chosen from static `.options(..)`, server-computed `.options_using(..)`, or the records of another resource (`.relationship(..)` / `belongs_to_many`). The renderer draws a floating multi-select listbox with removable chips and `Backspace` deletion.

:::showcase field-multi-select

## Usage {#usage}

```rust check="MultiSelect,make,relationship,label,options,searchable,min_items,max_items,default"
let allergens = MultiSelect::make(Product::allergens)
    .label("Allergens")
    .options([
        ("milk", "Milk"),
        ("egg", "Egg"),
        ("nut", "Tree nuts"),
        ("gluten", "Gluten"),
    ])
    .searchable()
    .max_items(5)
    .default(["milk"]);

let tags = MultiSelect::make(Product::tag_ids)
    .relationship(Tag::name)
    .label("Tags")
    .searchable()
    .min_items(1)
    .max_items(10);
```

## Options {#options}

### `make` {#make}

Creates a multi-select field bound to a column implementing `StringListValue` (`Vec<String>`, `Option<Vec<String>>`, `Json<Vec<String>>`, `Option<Json<Vec<String>>>`). Passing an incompatible column fails at compile time.

```rust check="MultiSelect,make"
MultiSelect::make(Product::allergens)
```

### `relationship` {#relationship}

Takes the choices from the records of another resource, shown by its title column and loaded from `GET {path}/_options/{resource}/{name}`. The list column stores the keys of the chosen records. On save the server checks every key against the target resource's `query(user)`; a key outside it is a `422` on the field and nothing is written. Reading the record returns each key's title in `multi_labels`, only for records the user may see.

```rust check="MultiSelect,make,relationship"
MultiSelect::make(Product::tag_ids).relationship(Tag::name)
```

### `belongs_to_many` {#belongs-to-many}

Chooses multiple records through a `#[belongs_to_many]` relation of the model: the field is not a column, its keys are read from and saved to the join table. The first argument is the name sent (such as `"tag_ids"`), the second the relation method, the third the title column of the related model.

```rust check="MultiSelect,belongs_to_many"
MultiSelect::belongs_to_many("tag_ids", Product::tags, Tag::name).label("Tags")
```

- Opening the edit form: the value is the keys of the joined records the user may see in the related resource's `query(user)`.
- Saving: adds and removes only within that scope, in the record's transaction. Joined records the user may not see stay joined. A new key outside the scope is a `422` on the field and nothing is written.
- A body without the field leaves the join table alone.
- The input type takes the field with `#[fill(skip)]` so it is not written to a column. Not available in an action dialog: `Panel::check` refuses it at startup.

### `options` {#options}

Embeds static `(value, label)` pairs directly in `_schema`. `Panel::check` requires every `MultiSelect` to provide static `.options(..)`, `.options_using(..)`, or a relationship.

```rust check="MultiSelect,make,options"
MultiSelect::make(Product::allergens).options([("milk", "Milk"), ("egg", "Egg")])
```

### `options_using` and `depends_on` {#options-using}

Computes dynamic choices on the server for `MultiSelect::make(..)` or `MultiSelect::make_untyped(..)` via `POST {path}/_options/{resource}/{field_path}` (up to 200 choices, with case- and Vietnamese-accent-insensitive `q` filtering on `label`). Listing sibling fields in `.depends_on(["..."])` causes the renderer to re-fetch choices whenever those fields change.

```rust check="MultiSelect,make,label,searchable,options_using,depends_on,OptionsContext,Choice,new"
MultiSelect::make(Product::allergens)
    .label("Allergens")
    .searchable()
    .depends_on(["category_id"])
    .options_using(|ctx: OptionsContext<User>| async move {
        let is_cake = ctx.form.get("category_id").and_then(|v| v.as_str()) == Some("1");
        Ok(if is_cake {
            vec![Choice::new("milk", "Milk"), Choice::new("egg", "Egg")]
        } else {
            vec![Choice::new("gluten", "Gluten")]
        })
    })
```

- **`OptionsContext<U>`:** provides `user`, `locale`, `record` (populated only after `can_update` on edit forms or `can_run` on single-record actions), `form`, `item`, `item_index`, and `q`.
- **Where allowed:** resource forms, both `Repeater` levels, and custom action dialogs; `Panel::check` refuses `options_using` in `RelationManager` forms, forbids combining it with `.options(..)`, `.relationship(..)`, or `belongs_to_many`, and verifies that `.depends_on(..)` targets real sibling fields in the same scope (not itself).
- **Re-validation on save:** on create, update, and action submission, every value in a non-empty array for a visible, unlocked `options_using` field must appear in the callback's choices (`q` empty), or the server returns `422` at the field path (empty arrays are left to `required`; callback errors are logged and return `500` without leaking details).

### `searchable` {#searchable}

Enables accent- and case-insensitive local filtering for static lists, or IME-safe 300 ms debounced remote lookup for relationships.

```rust check="MultiSelect,make,options,searchable"
MultiSelect::make(Product::allergens)
    .options([("milk", "Milk"), ("egg", "Egg")])
    .searchable()
```

### `min_items` and `max_items` {#bounds}

Caps the selection count within `1..=100` (`Panel::check` rejects `min_items > max_items` or out-of-range bounds at boot).

```rust check="MultiSelect,make,options,min_items,max_items"
MultiSelect::make(Product::allergens)
    .options([("milk", "Milk"), ("egg", "Egg"), ("nut", "Tree nuts")])
    .min_items(1)
    .max_items(3)
```

### `default` {#default}

Pre-selects string keys on `{path}/{slug}/create`.

```rust check="MultiSelect,make,options,default"
MultiSelect::make(Product::allergens)
    .options([("milk", "Milk"), ("egg", "Egg")])
    .default(["milk"])
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier.

```rust check="MultiSelect,make,options,label,required,disabled,hint,placeholder,column_span_full"
MultiSelect::make(Product::allergens)
    .options([("milk", "Milk"), ("egg", "Egg")])
    .label("Allergens")
    .placeholder("Choose allergens")
    .hint("Shown as a dietary notice on the storefront.")
    .required()
    .column_span_full()
```

## Testing {#testing}

Parse and validate string-list payloads cleanly using the shared `value` helpers:

```rust check="parse_string_list,validate_string_list"
let items = tinoleaf::value::parse_string_list(&raw_value)?;
tinoleaf::value::validate_string_list(&items, Some(1), Some(5), None)?;
```

:::cards
- forms/checkbox-list | CheckboxList | Multi-choice checklist with helper descriptions and bulk toggle.
- forms/tags-input | TagsInput | Free-text tags with IME protection and clickable suggestions.
:::
