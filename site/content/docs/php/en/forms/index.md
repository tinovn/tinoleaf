---
title: Forms
navTitle: Overview
sectionTitle: Forms
description: Declare sectioned create and edit forms in fluent PHP while keeping validation authoritative on Laravel Validator via Resource::rules().
order: 40
---

In Tinoleaf for PHP, `Resource::form(Form $form)` describes how the create and edit screens arrange fields, hints, defaults, and relationship pickers, while `Resource::rules()`, `mutateFormDataBeforeCreate()`, `mutateFormDataBeforeSave()`, `createRecord()`, and `updateRecord()` enforce server-side validation and Eloquent persistence on every write.

{{php-snippet:product-form}}

:::preview form

## Form component library {#component-library}

:::gallery forms

## How declarative forms work {#how-forms-work}

- **Shared layout for create and edit:** one `Resource::form(Form $form): Form` powers both `{path}/{slug}/create` and `{path}/{slug}/{key}/edit`.
- **Boot checks and live table verification:** every field builder takes a column name string (`TextInput::make('name')`, `MoneyInput::make('price')`), validated structurally at boot by `Panel::check()` and checked against real database columns by `php artisan tinoleaf:check`.
- **Minimal network writes:** creates omit empty fields; edits (`PATCH`) send only modified fields, automatically prepending `'sometimes'` to top-level rules via `Resource::updateRules($record)`.
- **Field-level validation errors:** `422` validation errors map directly back to their matching controls in the panel's language.
- **Built-in leave protection and floating save bar:** forms automatically confirm before discarding unsaved edits or in-flight uploads across SPA links, browser Back/Forward, and tab close, and reveal a floating `SaveBar` whenever a dirty resource form's footer scrolls out of view. Either behavior can be disabled per form:

```php check="Form,unsavedWarning,floatingSaveBar"
$form = Form::make()
    ->unsavedWarning(false)
    ->floatingSaveBar(false);
```

:::cards
- forms/sections-and-layout | Sections and layout | Configure 1–4 column grids, `Section`, `Tab`, `Fieldset`, `->aside()` panels, and full-width spans.
- forms/fields | Fields | Reference all fifteen PHP field builders, shared options, `Condition`, and relationship selects.
- forms/validation | Validation | Write `Resource::rules()`, partial `PATCH` updates, and unique checks.
- forms/optimistic-locking | Optimistic locking | Prevent concurrent lost updates with `Resource::$conflictCheck` and `409` comparison dialogs.
:::
