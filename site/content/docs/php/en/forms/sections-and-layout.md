---
title: Sections and layout
navTitle: Sections and layout
groupTitle: Guides
description: Arrange PHP form fields across 1–4 column grids, Section cards, horizontal Tab views, flat Fieldset groups, aside() panels, and columnSpan widths.
order: 41
---

A `Form` organizes fields either as a top-level list of `Section` cards or into horizontal tabs via `Form::tabs(..)` where each `Tab` holds one or more `Section` cards. Inside any `Section`, you can set a 1 to 4 column responsive grid, mix standalone fields with flat `Fieldset` groups, and size individual fields with `->columnSpan(1..4)` or `->columnSpanFull()`.

## 1–4 column grids and field spans {#columns-and-spans}

- **`Form::columns(1..4)`:** sets the default column count for the form (boot checks reject numbers outside `1..4`).
- **`Section::columns(1..4)` and `Fieldset::columns(1..4)`:** override the grid column count locally for a section or fieldset; on narrow viewports (`390 px`), every 2–4 column grid automatically collapses to a single column with no horizontal overflow.
- **`->columnSpan(1..4)` and `->columnSpanFull()`:** stretch an individual field across `1` to `4` columns or across the full row of its enclosing grid.
- **`->aside()`:** places a `Section` in the narrower right-hand column on wide screens (supported both at the root level and inside any `Tab`).

```php check="Form,Section,Fieldset,TextInput,MoneyInput,NumberInput,Textarea,columns,description,columnSpan,columnSpanFull,fieldset"
Form::make()
    ->columns(2)
    ->section(
        Section::make('Product details')
            ->description('Name, code, and storefront pricing.')
            ->columns(3)
            ->field(TextInput::make('name')->label('Name')->columnSpan(2)->required())
            ->field(TextInput::make('sku')->label('SKU')->mono()->required())
            ->fieldset(
                Fieldset::make('Pricing & stock')
                    ->columns(3)
                    ->field(MoneyInput::make('price')->label('Price')->required())
                    ->field(MoneyInput::make('compare_price')->label('Compare-at price'))
                    ->field(NumberInput::make('stock')->label('Stock')->min(0)->suffix('pcs')),
            )
            ->field(Textarea::make('description')->label('Description')->rows(5)->columnSpanFull()),
    );
```

## Multi-tab forms and `Fieldset` groups {#tabs-and-fieldset}

For rich resources such as `ProductResource` in the Shop sample application, splitting the form into two tabs keeps each view focused while preserving unsaved input across tab switches. When validation fails on a hidden tab, the renderer switches back to the first tab with errors and shows a red error count pill:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Form,Tab,Section,Fieldset,TextInput,MoneyInput,Toggle,Icon"
Form::make()->tabs(
    Tab::make('details', 'Details & pricing')
        ->icon(Icon::Cube)
        ->section(
            Section::make('Product details')
                ->columns(3)
                ->field(TextInput::make('name')->label('Name')->columnSpan(2)->required())
                ->field(TextInput::make('sku')->label('SKU')->mono()->required())
                ->fieldset(
                    Fieldset::make('Pricing')
                        ->columns(2)
                        ->field(MoneyInput::make('price')->label('Price')->required())
                        ->field(MoneyInput::make('compare_price')->label('Compare-at price')),
                ),
        ),
    Tab::make('visibility', 'Visibility')
        ->icon(Icon::Sliders)
        ->section(
            Section::make('Storefront')
                ->aside()
                ->field(Toggle::make('is_visible')->label('Visible in the shop')->default(true)),
        ),
);
```

- **Do not mix root sections with tabs:** boot checks reject forms that call both top-level `->section(..)` / `->field(..)` and `->tabs(..)` / `->tab(..)`, as well as empty tabs, empty fieldsets, or duplicate field names across tabs.
- **Untitled sections:** calling `Form::field(..)` or `Tab::field(..)` directly groups fields into an untitled section without a card heading (equivalent to `Section::make('')`).
- **Flat `_records` payloads:** `Tab`, `Section`, and `Fieldset` are purely visual containers; `_records` still reads and writes a single flat JSON object.

:::cards
- forms/tabs | Tabs | Split long forms into horizontal tabs with error badges and automatic error-tab focus.
- forms/fieldset | Fieldset | Flat titled group with its own 1–4 column grid inside a Section.
- forms/section | Section | Titled card grouping fields with descriptions and aside layouts.
- forms/validation | Validation | Pair form fields with server-side `Resource::rules()`.
:::
