---
title: MultiSelect
navTitle: MultiSelect
groupTitle: Fields
description: Multi-value picker backed by static options, records of another resource (JSON column or belongsToMany pivot), or server-computed dynamic choices (optionsUsing / dependsOn) in PHP.
order: 40.81
---

`MultiSelect::make($name)` lets users select multiple string values stored in a JSON array column (cast to `'array'`) or synced on a pivot table via `->belongsToMany(..)`, chosen from static options, records of another resource, or server-computed choices with `->optionsUsing(..)` and `->dependsOn(..)`. The renderer draws a floating multi-select listbox with removable chips and `Backspace` deletion.

:::showcase field-multi-select

## Usage {#usage}

```php check="MultiSelect,relationship,belongsToMany,label,option,searchable,minItems,maxItems,default"
$allergens = MultiSelect::make('allergens')
    ->label('Allergens')
    ->option('milk', 'Milk')
    ->option('egg', 'Egg')
    ->option('nut', 'Tree nuts')
    ->option('gluten', 'Gluten')
    ->searchable()
    ->maxItems(5)
    ->default(['milk']);

$tags = MultiSelect::make('tag_ids')
    ->belongsToMany('tags', 'name')
    ->label('Tags')
    ->searchable()
    ->minItems(1)
    ->maxItems(10);
```

## Options {#options}

### `MultiSelect::make` {#make}

Creates a multi-select field bound to a JSON array column name or a virtual field name paired with `->belongsToMany(..)`.

```php check="MultiSelect"
MultiSelect::make('allergens');
```

### `relationship` {#relationship}

Takes choices from records of another resource, shown by its title column and loaded from `GET {path}/_options/{resource}/{name}`. The JSON column stores the keys of the chosen records. On save, the server checks every key against the target resource's `query($user)`; a key outside it returns `422` on the field and writes nothing. Reading the record returns each key's title in `multi_labels`, only for records the user may see.

```php check="MultiSelect,relationship"
MultiSelect::make('tag_ids')->relationship(Tag::class, 'name');
```

### `belongsToMany` {#belongs-to-many}

Chooses multiple records through an Eloquent `BelongsToMany` relationship on the model: the field is not a column; its keys are read from and synced directly to the pivot table. Pass the Eloquent relationship method name (such as `'tags'`) and the related model's title column (default `'name'`).

```php check="MultiSelect,belongsToMany,label"
MultiSelect::make('tag_ids')->belongsToMany('tags', 'name')->label('Tags');
```

- Opening the edit form: the value holds the keys of joined records visible in the related resource's `query($user)`.
- Saving: adds and removes only within that scope inside the record's transaction. Joined records outside the user's scope remain attached. A new key outside scope returns `422` on the field and writes nothing.
- Omitting the field leaves the pivot table untouched.
- `Panel::check()` fails boot if the model lacks that `BelongsToMany` relation, if `disabledWhen` is attached, or if the field is placed inside an action dialog.

### `option` and `options` {#options}

Adds static `($value, $label)` pairs or passes a list of `Choice` instances / associative array to `->options([...])`. Boot validation requires every `MultiSelect` to declare static choices, a relationship (`relationship` / `belongsToMany`), or `optionsUsing`.

```php check="MultiSelect,option,options,Choice"
MultiSelect::make('allergens')
    ->option('milk', 'Milk')
    ->option('egg', 'Egg');

MultiSelect::make('allergens')
    ->options([new Choice('milk', 'Milk'), new Choice('egg', 'Egg')]);
```

### `optionsUsing` and `dependsOn` {#options-using}

Computes dynamic choices on the server for `MultiSelect` via `POST {path}/_options/{resource}/{field_path}`:

```php check="MultiSelect,optionsUsing,OptionsContext,Choice,dependsOn,searchable"
MultiSelect::make('related_codes')
    ->label('Related codes')
    ->searchable()
    ->optionsUsing(static fn (OptionsContext $oc): array => [
        new Choice('c_1', 'Core group'),
        new Choice('c_2', 'Extended group'),
    ])
    ->dependsOn('state');
```

- **`OptionsContext`:** carries `$oc->user`, `$oc->locale`, `$oc->record` (populated only after `Policy::update` or `canRun` on a single-record action), `$oc->form`, `$oc->item`, `$oc->itemIndex`, and `$oc->q`. The server filters by case- and Vietnamese-diacritic-insensitive substring match on `label`, caps responses at `200` choices, and logs callback errors behind a generic `500`.
- **Where supported & boot checks:** supported in resource forms, Repeater items (both levels), and action dialogs; not supported in `RelationManager` forms. Cannot be combined with `relationship`, `belongsToMany`, or static `option`/`options`; `dependsOn` must name sibling fields in the same scope (up to 10, unique, never itself).
- **Re-validation on save:** on record saves and action submits, every element submitted for a visible, unlocked `MultiSelect` must appear in the callback's choices (`$oc->q` empty); any disallowed value returns `422` at that field's path. Empty arrays are left to `required` / `minItems`.

### `searchable` {#searchable}

Enables accent- and case-insensitive local filtering for static lists or IME-safe 300 ms debounced `_options?q=` lookup for relationships.

```php check="MultiSelect,option,searchable"
MultiSelect::make('allergens')
    ->option('milk', 'Milk')
    ->option('egg', 'Egg')
    ->searchable();
```

### `minItems`, `maxItems`, and `default` {#bounds}

Caps selection counts within `1..100` and pre-selects an array of values on `{path}/{slug}/create`.

```php check="MultiSelect,option,minItems,maxItems,default"
MultiSelect::make('allergens')
    ->option('milk', 'Milk')
    ->option('egg', 'Egg')
    ->option('nut', 'Tree nuts')
    ->minItems(1)
    ->maxItems(3)
    ->default(['milk']);
```

### `label`, `required`, `disabled`, `hint`, `placeholder`, `columnSpanFull` {#common}

Supports every shared Tinoleaf PHP form field modifier.

```php check="MultiSelect,option,label,required,disabled,hint,placeholder,columnSpanFull"
MultiSelect::make('allergens')
    ->option('milk', 'Milk')
    ->option('egg', 'Egg')
    ->label('Allergens')
    ->placeholder('Choose allergens')
    ->hint('Shown as a dietary notice on the storefront.')
    ->required()
    ->columnSpanFull();
```

## Testing {#testing}

Inspect the emitted schema and `minItems` / `maxItems` bounds:

```php check="MultiSelect,option,minItems,maxItems,toSchema"
$schema = MultiSelect::make('allergens')
    ->option('milk', 'Milk')
    ->option('egg', 'Egg')
    ->minItems(1)
    ->maxItems(2)
    ->toSchema();
```

:::cards
- forms/checkbox-list | CheckboxList | Multi-choice checklist with descriptions and bulk toggle.
- forms/tags-input | TagsInput | Free-text tags with IME protection and clickable suggestions.
:::
