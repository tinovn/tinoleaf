---
title: Tabs
navTitle: Tabs
groupTitle: Layout components
description: Split PHP forms into horizontal PageTabs with Tab and Form::tabs, keep unsaved values across tabs, and jump automatically to the first tab with errors.
order: 40.92
---

`Tab::make($id, $label)` and `Form::tabs(..)` split large forms into horizontal tabs built on Tino Design System v2 `PageTabs`. Every tab shares one form state so switching tabs never drops typed values; when client validation or a server `422` response flags a field on another tab, the renderer shows a red error count pill on each affected tab, switches to the first tab with an error, and focuses its first invalid field.

:::showcase layout-tabs

## Usage {#usage}

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Tab,Section,TextInput,Textarea,Toggle,Icon"
Form::make()->tabs(
    Tab::make('details', 'Details & pricing')
        ->icon(Icon::Cube)
        ->section(
            Section::make('Product details')
                ->columns(3)
                ->field(TextInput::make('name')->label('Name')->columnSpan(2)->required())
                ->field(TextInput::make('sku')->label('SKU')->mono()->required()),
        ),
    Tab::make('description', 'Description & options')
        ->icon(Icon::Sliders)
        ->section(
            Section::make('Description')
                ->field(Textarea::make('description')->label('Description')),
        )
        ->section(
            Section::make('Visibility')
                ->aside()
                ->field(Toggle::make('is_visible')->label('Visible in the shop')->default(true)),
        ),
);
```

## Options {#options}

### `Tab::make` {#make}

Creates a tab with a unique slug identifier (lowercase ASCII letters, digits, `-`) and its visible tab label.

```php check="Tab"
Tab::make('details', 'Details & pricing');
```

### `icon` {#icon}

Attaches an `Icon` to the tab metadata (schema v1.3).

```php check="Tab,icon,Icon"
Tab::make('details', 'Details & pricing')->icon(Icon::Cube);
```

### `section`, `sections`, and `field`, `fields` {#section-and-field}

Each tab holds one or more `Section` cards (supporting `->columns(1..4)`, `->fieldset(..)`, and `->aside()`). Call `->field(..)` directly to append to an untitled section inside the tab.

```php check="Tab,Section,Toggle,section,field"
Tab::make('visibility', 'Visibility')
    ->section(
        Section::make('Storefront')
            ->field(Toggle::make('is_visible')->label('Visible in the shop')),
    );
```

### `Form::tabs` and `Form::tab` {#form-tabs}

`Form::tabs($tab1, $tab2, ...)` appends tabs in display order; `Form::tab($tab)` adds one tab at a time. Do not mix top-level `Form::section(..)` / `Form::field(..)` with `Form::tabs(..)`.

```php check="Form,Tab,Section,TextInput,tabs,section,field"
Form::make()->tabs(
    Tab::make('details', 'Details')->section(
        Section::make('Basics')->field(TextInput::make('name')),
    ),
    Tab::make('options', 'Options')->field(TextInput::make('sku')),
);
```

## Boot-time checks {#boot-checks}

`Panel::check()` stops the application if:

- A form mixes top-level sections/fields with `tabs`/`tab`.
- Two tabs share an ID, or a tab ID is not a valid slug (`a-z`, `0-9`, `-`).
- A tab has no sections or an empty label.
- Two tabs declare the same field name.

## Testing {#testing}

```php check="Json,Page"
$response = $this->actingAs($admin)
    ->getJson('/admin/_schema?page=products/create')
    ->assertOk();
$page = Json::decode(Page::class, $response->getContent());
```

:::cards
- forms/fieldset | Fieldset | Flat titled group with its own 1–4 column grid inside a Section.
- forms/sections-and-layout | Sections and layout | Full guide to 1–4 column grids, `columnSpan`, and layout rules.
:::
