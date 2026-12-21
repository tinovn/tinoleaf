---
title: Section
navTitle: Section
groupTitle: Layout components
description: Card container grouping related form fields in PHP with optional headings, descriptions, 1–4 column grids, and main/aside splits.
order: 40.9
---

`Section::make($title)` groups related inputs inside a `Card` (supporting 1 to 4 columns via `->columns(1..4)`). When paired with `->aside()`, the renderer arranges primary sections in the wider left track and aside sections in the narrower right track.

:::showcase layout-section

## Usage {#usage}

```php check="Form,Section,TextInput,MoneyInput,Toggle,columns,section,description,aside,field"
Form::make()
    ->columns(2)
    ->section(
        Section::make('Product details')
            ->description('Name, SKU, and storefront description.')
            ->field(TextInput::make('name')->label('Name')->required())
            ->field(TextInput::make('sku')->label('SKU')->mono()->required()),
    )
    ->section(
        Section::make('Pricing & visibility')
            ->aside()
            ->field(MoneyInput::make('price')->label('Price')->required())
            ->field(Toggle::make('is_visible')->label('Visible in the shop')->default(true)),
    );
```

## Options {#options}

### `Section::make` {#make}

Creates a section card with a heading; omit or pass `''` for an untitled card.

```php check="Section"
$main = Section::make('Product details');
$plain = Section::make('');
```

### `description` {#description}

Displays a concise subtitle line beneath the section title.

```php check="Section,description"
Section::make('Product details')
    ->description('Name, SKU, and storefront description.');
```

### `aside` {#aside}

Places the section in the narrower side column on wide screens.

```php check="Section,aside"
Section::make('Pricing & inventory')->aside();
```

### `field` and `fields` {#field}

Appends one field with `->field(..)` or a list with `->fields([...])` in declaration order.

```php check="Section,field,TextInput"
Section::make('Details')->field(TextInput::make('name'));
```

### `Form::columns` and `Form::section` {#form-columns}

`Form::columns` accepts `1` to `4` (default `1`; boot validation rejects values outside `1..4`). `Form::section` or `Form::sections([...])` registers each `Section` on the form.

```php check="Form,Section,columns,section,aside"
Form::make()
    ->columns(2)
    ->section(Section::make('Main'))
    ->section(Section::make('Sidebar')->aside());
```

## Testing {#testing}

```php check="Json,Page"
$response = $this->actingAs($admin)
    ->getJson('/admin/_schema?page=products/create')
    ->assertOk();
$page = Json::decode(Page::class, $response->getContent());
```

:::cards
- forms/sections-and-layout | Sections and layout | Detailed guide to 1–4 column grids and full-width fields.
- forms/text-input | TextInput | Add form fields inside a `Section`.
:::
