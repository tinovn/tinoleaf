---
title: Radio
navTitle: Radio
groupTitle: Fields
description: Single-choice vertical radio list or Tino UI RadioCards builder in Rust with per-option descriptions.
order: 40.83
---

`Radio` lets users choose a single value while seeing every option and its explanation up front. Call `.cards()` to render Tino Design System `RadioCards` (automatically spanning full width in a two-column form), or omit it for a vertical radiogroup with Arrow and `Space` keyboard support.

:::showcase field-radio

## Usage {#usage}

```rust check="Radio,make,label,options_with_description,cards,default,required"
let tier = Radio::make(Customer::tier)
    .label("Customer tier")
    .options_with_description([
        ("regular", "Regular", "Standard 1% loyalty points"),
        ("vip", "VIP", "Birthday gift and free nearby delivery"),
        ("new", "New", "Registered within the last 30 days"),
    ])
    .cards()
    .default("regular")
    .required();
```

## Options {#options}

### `make` {#make}

Creates a radio field bound to any single-value column on the model (just like `Select::make`).

```rust check="Radio,make"
Radio::make(Customer::tier)
```

### `options` and `options_with_description` {#options}

Declares `(value, label)` options or `(value, label, description)` options with helper copy. `Panel::check` requires at least one option.

```rust check="Radio,make,options,options_with_description"
Radio::make(Customer::tier).options([("regular", "Regular"), ("vip", "VIP")]);

Radio::make(Customer::tier).options_with_description([
    ("regular", "Regular", "Standard 1% loyalty points"),
    ("vip", "VIP", "Birthday gift and free nearby delivery"),
]);
```

### `cards` {#cards}

Renders the choices as Tino Design System `RadioCards` and spans the full width of a two-column form automatically.

```rust check="Radio,make,options_with_description,cards"
Radio::make(Customer::tier)
    .options_with_description([
        ("regular", "Regular", "Standard 1% loyalty points"),
        ("vip", "VIP", "Birthday gift and free nearby delivery"),
    ])
    .cards()
```

### `default` {#default}

Pre-selects a string option key on `{path}/{slug}/create`.

```rust check="Radio,make,options,default"
Radio::make(Customer::tier)
    .options([("regular", "Regular"), ("vip", "VIP")])
    .default("regular")
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `column_span_full` {#common}

Supports every shared Tinoleaf form field modifier.

```rust check="Radio,make,options,label,required,disabled,hint,column_span_full"
Radio::make(Customer::tier)
    .options([("regular", "Regular"), ("vip", "VIP")])
    .label("Customer tier")
    .hint("Applied automatically to future orders.")
    .required()
    .column_span_full()
```

## Testing {#testing}

Build a card-styled `Radio` field and verify `Panel::check` rejects empty option lists:

```rust check="Radio,make,options,cards,required"
let field = Radio::make(Customer::tier)
    .options([("regular", "Regular"), ("vip", "VIP")])
    .cards()
    .required();
```

:::cards
- forms/select | Select | Use a compact dropdown for long lists or remote relationships.
- forms/checkbox-list | CheckboxList | Use a checklist when multiple options may be picked together.
:::
