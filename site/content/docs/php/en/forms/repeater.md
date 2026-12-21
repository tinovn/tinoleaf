---
title: Repeater
navTitle: Repeater
groupTitle: Fields
description: Structured list field Repeater in PHP — up to 2 nested levels, server-owned lock_field, Condition rules, and eight server-side write rules.
order: 40.87
---

`Repeater::make($name)` edits a repeatable list of structured items inside resource forms and relation manager forms (up to **2 nested levels** using the same `Repeater::make(...)` builder). Items are stored as a JSON array in a JSON column on the Eloquent model (cast to `'array'`).

## Real-world `ProductResource` example {#shop-example}

The PHP Shop example uses `Repeater::make('option_groups')` for product option groups (2 levels: option groups → option values) with a server-owned `locked` flag, conditional `visibleWhen`, conditional `disabledWhen`, and dependent `optionsUsing` / `dependsOn`:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Repeater,TextInput,Select,Condition,OptionsContext,label,hint,columnSpanFull,addLabel,itemKey,itemLabel,lockField,collapsible,cloneable,minItems,maxItems,columns,field,required,maxLength,disabledWhen,visibleWhen,default,option,placeholder,searchable,optionsUsing,dependsOn"
Repeater::make('option_groups')
    ->label('Option groups')
    ->hint('Groups already referenced by orders are locked by the server and cannot be removed.')
    ->columnSpanFull()
    ->addLabel('Add option group')
    ->itemKey('code')
    ->itemLabel('name')
    ->lockField('locked')
    ->collapsible()
    ->cloneable()
    ->maxItems(10)
    ->columns(2)
    ->field(TextInput::make('name')->label('Group name')->required()->maxLength(80))
    ->field(
        Select::make('display')
            ->label('Display style')
            ->required()
            ->disabledWhen(Condition::eq('locked', true))
            ->default('buttons')
            ->option('buttons', 'Buttons')
            ->option('dropdown', 'Dropdown')
            ->option('swatch', 'Swatch'),
    )
    ->field(
        TextInput::make('swatch_note')
            ->label('Swatch note')
            ->visibleWhen(Condition::eq('display', 'swatch'))
            ->columnSpanFull(),
    )
    ->field(
        Select::make('show_if_group')
            ->label('Show when group selected')
            ->placeholder('Always show')
            ->optionsUsing(static fn (OptionsContext $oc): array => self::precedingOptionGroups($oc)),
    )
    ->field(
        Select::make('show_if_value')
            ->label('Show when value selected')
            ->visibleWhen(Condition::filled('show_if_group'))
            ->placeholder('Choose a value from the group above')
            ->searchable()
            ->optionsUsing(static fn (OptionsContext $oc): array => self::selectedGroupValues($oc))
            ->dependsOn('show_if_group'),
    )
    ->field(
        Repeater::make('values')
            ->label('Option values')
            ->visibleWhen(Condition::in('display', ['buttons', 'dropdown']))
            ->columnSpanFull()
            ->addLabel('Add value')
            ->itemKey('code')
            ->itemLabel('label')
            ->lockField('locked')
            ->minItems(1)
            ->maxItems(30)
            ->field(TextInput::make('label')->label('Label')->required()->maxLength(40)),
    );
```

## Supported column types {#supported-column-types}

A `Repeater` column stores an array of JSON objects in a real database JSON column (declare `'option_groups' => 'array'` in the Eloquent model's `$casts`).

## Builder methods {#options}

| Method | Default | Purpose |
| --- | --- | --- |
| `->field($field)` / `->fields([...])` | Required (`1..30`) | Appends a sub-field (`Tinoleaf\Forms\Components\*` or a level-2 `Repeater`) |
| `->addLabel('...')` | UI default | Label of the button that appends a new item |
| `->itemKey('code')` | Unset | App-assigned string key used to match existing items on update |
| `->itemLabel('name')` | Unset | Non-repeater sub-field name displayed as the item heading |
| `->lockField('locked')` | Unset | Server-owned boolean flag; items with `true` cannot be removed; needs `itemKey` |
| `->reorderable(bool)` | `true` | Enables or disables drag-and-drop and move buttons between items |
| `->collapsible(bool)` | `false` | Allows collapsing and expanding individual items |
| `->cloneable(bool)` | `false` | Allows cloning an item (cloned items drop `item_key`) |
| `->minItems($n)` | Unset (`0..200`) | Minimum item count on save (`->required()` requires at least `1`) |
| `->maxItems($n)` | Server cap `200` | Maximum item count on save (`1..200`) |
| `->columns($n)` | `1` | Grid columns (`1..4`) for sub-fields inside each item |
| `->default($items)` | Empty | Initial array of items or `RepeaterItem` entries on create forms |

`Repeater` supports the shared options `->label(..)`, `->required()`, `->disabled()`, `->disabledWhen(..)`, `->visibleWhen(..)`, `->hint(..)`, `->columnSpan(..)`, and `->columnSpanFull()`. It does not emit `placeholder`.

## Sub-fields and item conditions {#sub-fields}

Inside `Repeater`, use standard field builders directly: `TextInput`, `Textarea`, `Select` (static or `optionsUsing`), `Radio`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, `DateTimePicker`, `MultiSelect` (static or `optionsUsing`), `CheckboxList`, `TagsInput`, or `Repeater` (level 2).

Use `Condition` for `->visibleWhen(..)` and `->disabledWhen(..)` targeting sibling sub-fields in the same item, or targeting `itemKey` (string) and `lockField` (boolean):

```php check="Repeater,label,visibleWhen,Condition,itemKey,lockField,field,TextInput,disabledWhen,required,maxLength"
Repeater::make('values')
    ->label('Option values')
    ->visibleWhen(Condition::in('display', ['buttons', 'dropdown']))
    ->itemKey('code')
    ->lockField('locked')
    ->field(
        TextInput::make('label')
            ->label('Label')
            ->required()
            ->maxLength(40)
            ->disabledWhen(Condition::eq('locked', true)),
    );
```

## Dependent choices inside items {#dependent-choices}

`Select` and `MultiSelect` sub-fields inside a `Repeater` (both levels, on main resource forms — not in `RelationManager` forms) support `->optionsUsing(..)` and `->dependsOn(..)`. When a sibling dependency changes, the renderer posts to `POST {path}/_options/{resource}/{field_path}` using a dotted path without indexes (such as `option_groups.show_if_value`), sending `form`, `item`, and `item_index` (`[1]` or `[1, 0]`). On save, the server re-runs the callback for every visible, unlocked item and rejects disallowed values with `422` at the exact item path (such as `option_groups.1.show_if_value`).

## Boot checks {#boot-checks}

`Panel::check()` refuses to start with an actionable error if:

- A `Repeater` is placed inside a custom action dialog (only resource and relation manager forms support it).
- Nesting exceeds 2 levels (a level-2 `Repeater` contains another `Repeater`).
- Sub-field count is outside `1..30`, sub-field names duplicate, or a sub-field collides with `itemKey` / `lockField`.
- A forbidden sub-field is used: `FileUpload`, `JsonInput`, or a relationship `Select`/`MultiSelect` / `belongsToMany`.
- `itemLabel` does not name a non-repeater sub-field; `minItems > maxItems`; or a numeric `columnSpan` exceeds the repeater's `columns`.

## Eight server-side write rules {#server-rules}

Before running `Resource::rules()` and `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave`, the server normalizes each nesting level recursively (returning `422` at dotted paths such as `option_groups.1.values.0.label` in `Panel::locale`):

1. **Shape:** the value must be an array of objects or `null` (`null` = empty array); unknown keys are stripped; every cell must match its sub-field kind.
2. **Count:** enforces `maxItems` (default cap `200`), `minItems`, and `required` (`>= 1`).
3. **Item key (`itemKey`):** on update, keys matching a stored item at the same level and under the same parent identify existing items; unmatched keys are dropped so the item becomes new; duplicate keys return `422` at `items.{i}`; create drops every key; new items are saved **without a key** so the app assigns keys explicitly.
4. **Server-owned lock (`lockField`):** existing items keep their stored bool (`false` when missing); new items get `false`; client-supplied values are always ignored.
5. **Locked removal guard:** on update, every stored item with `lockField == true` or containing a locked descendant must remain under the same parent by `itemKey`; removing or hiding it returns `422` (`"«{label}» is locked and cannot be removed."`).
6. **Hidden and locked sub-fields:** `visibleWhen` is evaluated in dependency order (hidden sub-fields become `null` and are **omitted** from the saved item), followed by `disabled`/`disabledWhen` (existing items keep their stored sub-value; new items use `->default(..)` or omit).
7. **Visible sub-field validation:** validates `required`, Unicode `maxLength`, static options, numeric/money `min`/`max`, `date`/`datetime` formats, tag limits, and nested repeaters recursively.
8. **Hand-off to app persistence:** the normalized array flows into `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave` and is saved via Eloquent.

## Assigning keys to new items in `mutateFormDataBeforeCreate` / `mutateFormDataBeforeSave` {#assigning-keys}

Tinoleaf never generates `itemKey` values automatically; assign incremental codes (such as `g_<n>` / `v_<n>`) before saving so key formats stay under application control:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Repeater"
private static function assignOptionGroupCodes(array $groups): array
{
    $maxGroup = 0;
    $maxValue = 0;

    foreach ($groups as $group) {
        if (is_string($group['code'] ?? null) && str_starts_with($group['code'], 'g_')) {
            $maxGroup = max($maxGroup, (int) substr($group['code'], 2));
        }
        foreach (($group['values'] ?? []) as $value) {
            if (is_string($value['code'] ?? null) && str_starts_with($value['code'], 'v_')) {
                $maxValue = max($maxValue, (int) substr($value['code'], 2));
            }
        }
    }

    foreach ($groups as &$group) {
        if (empty($group['code'])) {
            $group['code'] = 'g_' . (++$maxGroup);
        }
        if (isset($group['values']) && is_array($group['values'])) {
            foreach ($group['values'] as &$value) {
                if (empty($value['code'])) {
                    $value['code'] = 'v_' . (++$maxValue);
                }
            }
        }
    }

    return $groups;
}
```

## Displaying on view pages {#view-page}

There is no dedicated repeater entry. To display a `Repeater` column on a view page (`Infolist`), use `JsonEntry::make('option_groups')` — the server renders a 2-space indented JSON block.

:::cards
- forms/fields | Fields | Review all fifteen field builders, `visibleWhen`, `disabledWhen`, and `Condition`.
- forms/json-input | JsonInput & JsonEntry | Use `JsonEntry` to render JSON or Repeater columns on infolists.
:::
