---
title: Fields
navTitle: Fields
groupTitle: Guides
description: Reference all fifteen PHP form field builders in Tinoleaf\Forms\Components, shared options, conditional visibleWhen and disabledWhen rules, Condition helpers, and scoped relationship selects.
order: 42
---

Tinoleaf for PHP provides fifteen field builders under `Tinoleaf\Forms\Components`, shared uniformly across resource forms, `Repeater` sub-fields, and `Action` modal dialogs.

## Field builders {#field-builders}

| Builder | Stored column type | Specific methods |
| --- | --- | --- |
| `TextInput::make('name')` | String | `->email()`, `->tel()`, `->url()`, `->maxLength($n)`, `->mono()`, `->suffix(..)`, `->default($val)` |
| `Textarea::make('description')` | Multi-line string | `->rows($n)`, `->maxLength($n)`, `->default($val)` |
| `MoneyInput::make('price')` | Minor-unit integer | `->currency('VND')`, `->decimals($n)`, `->min($n)` (default `0`), `->max($n)`, `->default($n)` |
| `NumberInput::make('stock')` | Integer or float | `->min(..)`, `->max(..)`, `->step(..)`, `->suffix(..)`, `->default(..)` |
| `Select::make('category_id')` | String or foreign key | `->option($val, $label)`, `->options(..)`, `->relationship(..)`, `->searchable()`, `->optionsUsing(..)`, `->dependsOn(..)`, `->default($val)` |
| `MultiSelect::make('allergens')` | JSON array or join table `->belongsToMany('tags', 'name')` | `->option(..)`, `->options(..)`, `->relationship(..)`, `->belongsToMany(..)`, `->searchable()`, `->minItems(..)`, `->maxItems(..)`, `->optionsUsing(..)`, `->dependsOn(..)`, `->default(..)` |
| `CheckboxList::make('channels')` | JSON string array | `->option(..)`, `->optionWithDescription(..)`, `->options(..)`, `->columns(1..3)`, `->bulkToggleable()`, `->minItems(..)`, `->maxItems(..)`, `->default(..)` |
| `Radio::make('tier')` | String | `->option(..)`, `->optionWithDescription(..)`, `->options(..)`, `->cards()`, `->default($val)` |
| `TagsInput::make('options')` | JSON string array | `->suggestions(...)`, `->maxItems(..)`, `->maxTagLength(..)`, `->default(..)` |
| `Toggle::make('is_visible')` | Boolean | `->default(bool)` |
| `DatePicker::make('due_on')` | `YYYY-MM-DD` date string | `->default($ymd)` |
| `DateTimePicker::make('placed_at')` | RFC 3339 timestamp in panel timezone | `->default($rfc3339)` |
| `FileUpload::make('image_path')` | Storage key string or JSON key list | `->image()`, `->multiple()`, `->maxFiles(..)`, `->maxKb(..)`, `->acceptedTypes(...)`, `->disk(..)`, `->directory(..)` |
| `JsonInput::make('specs')` | JSON text or JSON column | `->rows(4..30)`, `->default($json)` |
| `Repeater::make('option_groups')` | JSON item array (up to 2 levels) | `->field(..)`, `->fields(..)`, `->addLabel(..)`, `->itemKey(..)`, `->itemLabel(..)`, `->lockField(..)`, `->reorderable(..)`, `->collapsible(..)`, `->cloneable(..)`, `->minItems(..)`, `->maxItems(..)`, `->columns(..)`, `->default(..)` |

## Shared options on every `Field` {#shared-options}

Every field builder extends `Tinoleaf\Forms\Components\Field` and supports these common methods (`Repeater` and `FileUpload` omit `placeholder` in schema):

- `->label('...')` — overrides the label derived from the column name (`category_id` defaults to `'Category'`).
- `->required()` — marks the field required in the UI (keep aligned with `'required'` in `Resource::rules()`).
- `->disabled()` — displays the value read-only in the form; the server ignores submitted values.
- `->disabledWhen(Condition)` — conditionally locks the field based on another field in the same scope.
- `->visibleWhen(Condition)` — shows the field only when the condition holds; hidden fields are ignored on save and evaluate as `null` for dependent conditions.
- `->hint('...')` — helper copy rendered beneath the control.
- `->placeholder('...')` — placeholder text inside empty inputs and selects.
- `->columnSpan(1..4)` and `->columnSpanFull()` — spans specific columns or the full row of a multi-column form.
- `->rules($rules)` — attaches Laravel validation rules directly on the field.

## Conditional visibility and locking (`visibleWhen` & `disabledWhen`) {#disabled-when}

Attach `->visibleWhen(Condition::...)` to hide a field completely when the condition is `false` (the renderer skips drawing and `required` validation, and the server ignores submitted values just like locked fields):

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="Textarea,label,hint,rows,maxLength,visibleWhen,Condition"
Textarea::make('hidden_reason')
    ->label('Hidden reason')
    ->hint('Shown only when Visible in the shop is off.')
    ->rows(3)
    ->maxLength(500)
    ->visibleWhen(Condition::eq('is_visible', false));
```

Attach `->disabledWhen(Condition::...)` to disable an input in the browser while keeping it visible and **ignore submitted values on the server** whenever the condition evaluates to `true`:

```php file="php/examples/shop/app/Tinoleaf/Admin/Resources/ProductResource.php" check="MoneyInput,label,hint,disabledWhen,Condition"
MoneyInput::make('sale_price')
    ->label('Sale price')
    ->hint('Enabled only when On sale is turned on.')
    ->disabledWhen(Condition::eq('on_sale', false));
```

### Condition operators (`Tinoleaf\Forms\Condition`) {#when-operators}

Because PHP fields use string names, the same `Condition` class works across resource forms, relation manager forms, `Repeater` items (including string `itemKey` and boolean `lockField`), and custom action dialogs:

| Schema op | PHP helper | Supported target field types | Comparison value type |
| --- | --- | --- | --- |
| `eq` | `Condition::eq('field', $val)` | Single-value fields (`text`, `textarea`, `select`, `radio`, `toggle`, `number`, `money`, `date`, `datetime`) or `itemKey`/`lockField` | `toggle`/`lockField` → `bool`, `number`/`money` → number, others → string |
| `neq` | `Condition::neq('field', $val)` | Single-value fields | Same as `Condition::eq` |
| `in` | `Condition::in('field', [$v1, $v2])` | Single-value fields | Non-empty list (1..50) matching target type |
| `not_in` | `Condition::notIn('field', [$v1, $v2])` | Single-value fields | Non-empty list (1..50) matching target type |
| `filled` | `Condition::filled('field')` | Any field type | No value (non-`null`, non-`''`, non-empty list) |
| `blank` | `Condition::blank('field')` | Any field type | No value (`null`, `''`, or empty list) |

### Boot checks and evaluation order {#disabled-when-limits}

`Panel::check()` validates every `visibleWhen` and `disabledWhen` rule at startup and stops boot with a fix-it error when violated:

- **Same scope:** the target field must exist in the same resource form (across any section or tab), the same relation manager form, the same custom action dialog, or the same `Repeater` item (including `itemKey` and `lockField`). Self-references are rejected.
- **Chaining:** `visibleWhen` **supports acyclic chains**; cycles fail boot. `disabledWhen` keeps the no-chaining rule (targets cannot declare `disabledWhen`) and is not supported on `FileUpload` or `MultiSelect::belongsToMany`.
- **Types and static options:** for `eq`, `neq`, `in`, and `not_in`, the target must be a single-value field, values must be finite and match the target type, and static `Select`/`Radio` targets reject values not listed in `->option(..)`.

### `Resource::rules()` for conditional fields {#disabled-when-inputs}

On save (`POST` or `PATCH` on resource forms, relation manager forms, and custom action dialogs), the server evaluates in fixed order: (1) merge stored values (on update) or `->default(..)`/blank (on create and action dialogs), overlaid with submitted values for non-statically-disabled fields; (2) evaluate `visibleWhen` in dependency order, turning hidden fields into `null`; (3) evaluate `disabledWhen` on that state. Submitted values for hidden or locked fields are **stripped before validation**: updates preserve stored values; creates and action dialogs substitute `->default(..)` or omit. Declare `'nullable'` or `'sometimes'` in `rules()` for conditional fields:

```php check="Condition,MoneyInput,Textarea"
public static function rules(?Model $record = null): array
{
    return [
        'on_sale' => ['sometimes', 'boolean'],
        'sale_price' => ['nullable', 'integer', 'min:0'],
        'is_visible' => ['sometimes', 'boolean'],
        'hidden_reason' => ['nullable', 'string', 'max:500'],
    ];
}
```

## Static and relationship `Select` fields {#select-fields}

`Select::make` accepts either chained `->option($value, $label)` calls or `->relationship($modelOrRelation, $titleColumn = 'name')`:

```php check="Select,label,option,required,relationship,searchable,hint"
Select::make('status')
    ->label('Status')
    ->option('new', 'Pending')
    ->option('paid', 'Paid')
    ->required();

Select::make('customer_id')
    ->label('Customer')
    ->relationship(Customer::class, 'name')
    ->searchable()
    ->hint('Leave blank for walk-in customers.');
```

When `->relationship(..)` is set, the renderer loads up to 50 choices from `GET {path}/_options/{resource}/{field}?q=...`, filtered by both the caller's form permission (`Policy::create` or `Policy::update`) and the target resource's `Policy::viewAny` + `query($user)`.

:::cards
- forms/repeater | Repeater | Structured lists up to 2 levels deep, server-owned `lock_field`, and `Condition` helpers.
- forms/json-input | JsonInput & JsonEntry | Edit and view JSON columns with syntax validation, 65536-byte cap, and 2-space pretty formatting.
- forms/validation | Validation | Validate submitted field values and relationship IDs with Laravel `Validator`.
- core-concepts/localization-and-money | Languages, money and time zones | Understand integer minor-unit `MoneyInput` and RFC 3339 timestamps.
:::
