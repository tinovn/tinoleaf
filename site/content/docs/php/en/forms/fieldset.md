---
title: Fieldset
navTitle: Fieldset
groupTitle: Layout components
description: Flat titled field group with its own 1–4 column grid inside a PHP Section, avoiding nested shadowed cards.
order: 40.94
---

`Fieldset::make($title)` groups related fields inside a `Section` using semantic `<fieldset>` and `<legend>` elements on a flat bordered surface (no nested `Card` shadow inside a `Card`). Each `Fieldset` can declare its own 1 to 4 column grid while `_records` payloads remain completely flat.

:::showcase layout-fieldset

## Usage {#usage}

```php check="Section,Fieldset,TextInput,MoneyInput,NumberInput,columns,field,fieldset,columnSpan"
Section::make('Product details')
    ->columns(3)
    ->field(TextInput::make('name')->label('Name')->columnSpan(2)->required())
    ->field(TextInput::make('sku')->label('SKU')->mono()->required())
    ->fieldset(
        Fieldset::make('Pricing & stock')
            ->columns(3)
            ->field(MoneyInput::make('price')->label('Price')->required())
            ->field(MoneyInput::make('compare_price')->label('Compare-at price'))
            ->field(NumberInput::make('stock')->label('Stock')->min(0)->suffix('pcs')),
    );
```

## Options {#options}

### `Fieldset::make` {#make}

Creates a titled fieldset group with a required `<legend>` title (boot checks reject blank titles).

```php check="Fieldset"
Fieldset::make('Pricing & stock');
```

### `columns` {#columns}

Sets a local 1 to 4 column grid inside the fieldset. When omitted, it inherits the enclosing `Section` or `Form` column count; on narrow viewports (`390 px`), every multi-column grid collapses to 1 column.

```php check="Fieldset,MoneyInput,NumberInput,columns,field"
Fieldset::make('Pricing & stock')
    ->columns(3)
    ->field(MoneyInput::make('price')->label('Price')->required())
    ->field(MoneyInput::make('compare_price')->label('Compare-at price'))
    ->field(NumberInput::make('stock')->label('Stock')->min(0)->suffix('pcs'));
```

### `field`, `fields`, and `Section::fieldset` {#field-and-section-fieldset}

`Fieldset::field(..)` (or `->fields([...])`) appends fields in order (supporting `->columnSpan(1..4)` and `->columnSpanFull()`). `Section::fieldset(..)` inserts the group in declaration order alongside standalone fields; whenever a `Section` contains a `Fieldset`, schema v1.3 emits `fields: []` and places the ordered mix in `items`.

```php check="Section,Fieldset,TextInput,field,fieldset"
Section::make('Details')
    ->field(TextInput::make('name')->label('Name'))
    ->fieldset(Fieldset::make('Identity')->field(TextInput::make('sku')->label('SKU')->mono()));
```

## Boot-time checks {#boot-checks}

- `Fieldset::columns(..)` outside `1..4` fails panel boot checks.
- An empty `Fieldset` or blank title fails panel boot checks.
- Fields inside a `Fieldset` are flattened when compiling the form so `_records` and `_options` read, write, and check relationship scopes identically to top-level fields.

## Testing {#testing}

```php check="Json,Page"
$response = $this->actingAs($admin)
    ->getJson('/admin/_schema?page=products/create')
    ->assertOk();
$page = Json::decode(Page::class, $response->getContent());
```

:::cards
- forms/tabs | Tabs | Combine `Fieldset` groups inside multi-tab forms.
- forms/sections-and-layout | Sections and layout | Full guide to 1–4 column grids, `columnSpan`, and layout rules.
:::
