---
title: Forms
navTitle: Overview
sectionTitle: Forms
description: Declare sectioned create and edit forms in typed Rust while keeping validation authoritative on your CreateInput and UpdateInput structs.
order: 40
---

In Tinoleaf, `Resource::form` describes how the create and edit screens arrange fields, hints, defaults, and relationship pickers, while `CreateInput` and `UpdateInput` enforce server-side validation rules on every submission.

{{snippet:product-form}}

:::preview form

## Form component library {#component-library}

:::gallery forms

## How declarative forms work {#how-forms-work}

- **Shared layout for create and edit:** one `Form<Self::Model>` powers both `{path}/{slug}/create` and `{path}/{slug}/{key}/edit`.
- **Compile-time model binding:** every field builder takes a typed `Column<M, T>` (`TextInput::make(Product::name)`, `MoneyInput::make(Product::price)`), catching field-name typos and type mismatches during `cargo build`.
- **Minimal network writes:** a create request omits empty fields so database defaults apply cleanly; an edit (`PATCH`) sends only modified fields, paired with `Sometimes<T>` on `UpdateInput`.
- **Server-side validation errors:** `422` validation errors map directly back to their matching field names in the panel's language.
- **Built-in leave protection and floating save bar:** forms automatically confirm before discarding unsaved edits or in-flight uploads across SPA links, browser Back/Forward, and tab close, and reveal a floating `SaveBar` whenever a dirty resource form's footer scrolls out of view. Either behavior can be disabled per form:

```rust check="Form,new,unsaved_warning,floating_save_bar"
let form = Form::new()
    .unsaved_warning(false)
    .floating_save_bar(false);
```

:::cards
- forms/sections-and-layout | Sections and layout | Configure one- or two-column grids, titled sections, `.aside()` panels, and full-width spans.
- forms/fields | Fields | Reference all fifteen typed field builders, `visible_when`/`disabled_when`, and relationship selects.
- forms/repeater | Repeater | Build 2-level repeatable sub-forms with server-owned keys and locked-item protection.
- forms/validation | Validation | Write `#[laravel::input]` validation rules, partial `PATCH` updates, and unique checks.
- forms/optimistic-locking | Optimistic locking | Prevent concurrent lost updates with `Resource::CONFLICT_CHECK` and `409` comparison dialogs.
:::
