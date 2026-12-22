---
title: Radio
navTitle: Radio
groupTitle: Fields
description: Single-choice vertical radio list, Tino UI RadioCards, or compact ChoiceButtons with icons and semantic colors in Rust.
order: 40.83
---

`Radio` lets users choose a single value while seeing every option up front. Call `.cards()` to render Tino Design System `RadioCards` (automatically spanning full width in a two-column form), call `.buttons()` to render compact `ChoiceButtons` with optional icons and semantic colors (`1..=6` options), or omit both for a vertical radiogroup with Arrow and `Space` keyboard support.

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

### `buttons`, `option_button`, and `choice_options` {#buttons}

Call `.buttons()` to render `1..=6` choices as Tino Design System `ChoiceButtons` with optional `Icon` and semantic `Color` accents (mutually exclusive with `.cards()`, verified by `Panel::check` at boot while keeping identical server choice validation). Add options concisely with `.option_button(..)` or pass `ChoiceWithDescription` structs to `.choice_options(..)`:

```rust check="Radio,make_untyped,buttons,option_button,Icon,Blocks,List,Tag,Color,Info,Neutral,Warning,ChoiceWithDescription,choice_options,new,description,icon,color"
let display = Radio::make_untyped("display")
    .buttons()
    .option_button("buttons", "Buttons", Icon::Blocks, Color::Info)
    .option_button("dropdown", "Dropdown", Icon::List, Color::Neutral)
    .option_button("swatch", "Swatches", Icon::Tag, Color::Warning);

let mode = Radio::make(Product::sku)
    .buttons()
    .choice_options([
        ChoiceWithDescription::new("featured", "Featured")
            .description("Pinned at the top of the catalog")
            .icon(Icon::Crown)
            .color(Color::Warning),
        ChoiceWithDescription::new("standard", "Standard")
            .icon(Icon::Cube)
            .color(Color::Neutral),
    ]);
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
