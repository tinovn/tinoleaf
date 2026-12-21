---
title: Select
navTitle: Select
groupTitle: Fields
description: Static dropdown, remote belongs_to Combobox, or server-computed dynamic choices (optionsUsing / dependsOn) in PHP.
order: 40.3
---

`Select::make($name)` operates in three modes: with chained `->option($value, $label)` calls, the renderer draws a static dropdown; with `->relationship(Category::class, 'name')`, the renderer draws a searchable `Combobox` backed by `GET {path}/_options/{resource}/{field}` (up to 50 choices scoped through the target resource's `query($user)` and `Policy::viewAny`); with `->optionsUsing(..)`, the server computes choices via `POST {path}/_options/{resource}/{field_path}` from the current form state (up to 200 choices) and re-validates submitted values on save.

:::showcase field-select

## Usage {#usage}

```php check="Select,label,option,default,required,relationship,searchable"
$status = Select::make('status')
    ->label('Status')
    ->option('new', 'Pending')
    ->option('ship', 'Shipping')
    ->option('paid', 'Paid')
    ->option('cancel', 'Cancelled')
    ->default('new')
    ->required();

$category = Select::make('category_id')
    ->label('Category')
    ->relationship(Category::class, 'name')
    ->searchable()
    ->required();
```

## Options {#options}

### `Select::make` {#make}

Creates a select field bound to a status or foreign-key column name.

```php check="Select"
Select::make('category_id');
```

### `option` and `options` {#option}

Appends static `($value, $label)` pairs with `->option(..)` or passes a list of `Choice` instances / associative `array<string, string>` to `->options([...])`.

```php check="Select,option"
Select::make('status')
    ->option('new', 'Pending')
    ->option('paid', 'Paid');
```

### `relationship` {#relationship}

Binds a foreign key to the target model's title column via `->relationship($modelOrRelation, $titleColumn = 'name')`. Boot validation requires the target model's resource to be registered in the same panel, and writes reject out-of-scope foreign keys with `422`.

```php check="Select,relationship"
Select::make('category_id')->relationship(Category::class, 'name');
```

### `optionsUsing` and `dependsOn` {#options-using}

Computes dynamic choices on the server from the current form or action dialog state. Available on non-relationship `Select` fields.

```php check="Select,optionsUsing,OptionsContext,Choice,dependsOn,searchable"
Select::make('sub_state')
    ->label('Sub-state')
    ->searchable()
    ->optionsUsing(static fn (OptionsContext $oc): array => [
        new Choice('ready', 'Ready'),
    ])
    ->dependsOn('state');
```

- **`Tinoleaf\Forms\OptionsContext` properties:**
  - `$oc->user` (`Authenticatable`) and `$oc->locale` (`Locale`): the signed-in user and panel locale.
  - `$oc->record` (`?string`): key of the record being edited or acted on — populated only after the server verifies `Policy::update` (edit form) or `canRun` (single-record action); `null` on create forms and non-record actions.
  - `$oc->form` (`array<string, mixed>`): current values of the entire form or dialog (client-sent during `POST _options` so use only for filtering; server-normalized when re-validating on save).
  - `$oc->item` (`?array`) and `$oc->itemIndex` (`list<int>`): enclosing Repeater item and its 0-based path up to 2 levels (such as `[1]` or `[1, 0]`); empty outside a Repeater.
  - `$oc->q` (`string`): optional search text (≤ 100 chars). The server further filters choices by case- and Vietnamese-diacritic-insensitive substring match on `label` and caps the response at `200` items. Callback exceptions are logged and return a generic `500` without leaking details.
- **`dependsOn(string ...$fields)`:** names `1..10` sibling fields in the same scope; when any of them changes, the renderer re-fetches `POST {path}/_options/{resource}/{field_path}`.
- **Where supported & boot checks:** supported in main resource forms, inside Repeater items (both levels), and in custom action dialogs; **not** supported in `RelationManager` forms. `Panel::check()` refuses to start if `optionsUsing` is combined with `relationship` or static `option`, if `dependsOn` is set without `optionsUsing`, targets itself, duplicates a name, exceeds 10 fields, or references a field outside the same scope.
- **Re-validation on save:** on `POST`/`PATCH _records` (main form and Repeater items) and `POST _action` dialogs, every visible, unlocked `optionsUsing` field with a non-empty value re-runs the callback with normalized `form`, `item`/`itemIndex`, verified `record`, and empty `q`. A value outside the returned list returns `422` at the field's path (such as `option_groups.1.show_if_value`); empty values are left to `required`.

Real-world Shop PHP example (`option_groups` on `ProductResource`):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Select,Condition,OptionsContext,Choice,label,hint,placeholder,visibleWhen,searchable,optionsUsing,dependsOn"
Select::make('show_if_group')
    ->label('Show when group selected')
    ->hint('Lists only groups placed before this one in the same form.')
    ->placeholder('Always show')
    ->optionsUsing(static fn (OptionsContext $oc): array => self::precedingOptionGroups($oc));

Select::make('show_if_value')
    ->label('Show when value selected')
    ->visibleWhen(Condition::filled('show_if_group'))
    ->placeholder('Choose a value from the group above')
    ->searchable()
    ->optionsUsing(static fn (OptionsContext $oc): array => self::selectedGroupValues($oc))
    ->dependsOn('show_if_group');
```

### `searchable` {#searchable}

Enables remote query filtering (`?q=` for `relationship`, or `q` in the `POST _options` body for `optionsUsing`).

```php check="Select,relationship,searchable"
Select::make('category_id')
    ->relationship(Category::class, 'name')
    ->searchable();
```

### `default` {#default}

Pre-selects a string option value on `{path}/{slug}/create`.

```php check="Select,default"
Select::make('status')->default('new');
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier.

```php check="Select,label,required,disabled,hint,placeholder,columnSpanFull"
Select::make('category_id')
    ->label('Product category')
    ->placeholder('Choose a category')
    ->hint('Shows only categories visible to your account.')
    ->required()
    ->columnSpanFull();
```

## Testing {#testing}

```php check="Json,Options"
$response = $this->actingAs($admin)
    ->getJson('/admin/_options/products/category_id?q=banh')
    ->assertOk();
Json::decode(Options::class, $response->getContent());
```

:::cards
- tables/select-filter | SelectFilter | Dropdown, chip strip, and relationship filter for PHP list tables.
- resources/scoping | Row scoping | How foreign-key writes are checked against the target resource's `query($user)`.
:::
