---
title: Optimistic locking & conflict warnings
navTitle: Optimistic locking
groupTitle: Guides
description: Prevent silent lost updates without adding database columns using Resource::$conflictCheck, row-locked lockForUpdate() transactions, and 409 comparison dialogs.
order: 44
---

When two operators edit the same record concurrently, the second save can silently overwrite changes committed moments earlier. Setting `protected static bool $conflictCheck = true;` on a `Resource` enables optimistic locking across edit forms, `has_many` relation modals, inline cell edits, and single-record actions without adding a `lock_version` column to your schema.

## Enabling `$conflictCheck` on a Resource {#enabling-conflict-check}

`Resource::$conflictCheck` defaults to `false` so existing JSON responses and write flows remain byte-for-byte unchanged unless opted in per resource:

```php check="Resource,conflictCheck,Form,TextInput,MoneyInput"
use Tinoleaf\Forms\Components\MoneyInput;
use Tinoleaf\Forms\Components\TextInput;
use Tinoleaf\Forms\Form;
use Tinoleaf\Resource;

final class ProductResource extends Resource
{
    protected static string $model = Product::class;
    protected static string $slug = 'products';
    protected static string $label = 'Products';
    protected static bool $conflictCheck = true;

    public static function form(Form $form): Form
    {
        return $form->fields([
            TextInput::make('name')->label('Product name')->required(),
            MoneyInput::make('price')->label('Price')->vnd()->required(),
        ]);
    }
}
```

The field name `_expected_version` is reserved by the optimistic locking protocol; declaring a form field with that name stops startup in `Panel::check()`.

## Column-free `v1:<32-hex>` version tokens {#version-tokens}

When `$conflictCheck` is enabled, the server emits a `v1:<32 lowercase hex>` token in `Record.version` (`GET _records`), `InfolistRecord.version` (`GET _infolist`), and `Row._version` (`GET _rows` and editable `has_many` relation rows):

- **Independent of `updated_at` precision:** a domain-separated `HMAC-SHA256` (`tinoleaf:record-version:v1`) signs all canonicalized Eloquent model attributes together with the sorted primary keys of every `MultiSelect::belongsToMany` join table using `config('app.key')`. Two writes within the same second on MySQL `DATETIME(0)`, `Repeater` JSON edits, and many-to-many pivot changes all produce a new version token immediately.
- **Soft compatibility for external API clients:** the Tinoleaf renderer automatically attaches `_expected_version` (`PATCH _records` and `has_many` updates) or `expected_version` (`PATCH _cell` and single-record `POST _action`) whenever a version token is present. External HTTP scripts that omit the version field continue to work as normal partial updates.

## Transactional locking and `409` redaction {#security-and-redaction}

- **Single `lockForUpdate()` transaction:** writes open a `DB::connection()->transaction(...)`, lock the row via `->lockForUpdate()` (`SELECT ... FOR UPDATE` on PostgreSQL and MySQL) scoped by `Resource::query($user)`, and verify `Policy::update` (or the action's `canRun` gate) **before** comparing version tokens in constant time (`hash_equals`). Unauthorized callers always receive `404` or `403`, never `409` or `422`.
- **Redacted `409 RecordConflictError` payloads:** `current_data` is included only when `Policy::view` allows viewing the record. Fields hidden by `visibleWhen` (evaluated against real unmasked server values), credential columns (`password`, `token`, `secret`, `api_key`), and related records outside `TargetResource::query($user)` are omitted or masked so the UI displays *"Outside view scope"* without leaking unrevealed values.

## Conflict resolution in the renderer {#renderer-resolution}

- **Edit pages and `RelationManager` dialogs:** your typed edits remain intact while a 3-column comparison dialog (*Field*, *Your value*, *Current server value*) highlights fields edited in both sessions versus fields changed only on the server. Operators can **Back to form**, **Load latest from server**, or **Keep and save my changes** (re-submitting only dirty fields against the new `current_version` so non-overlapping edits from colleagues are preserved).
- **Inline cell editing (`InlineEditPopover`) and `ActionDialog`:** the open popover or dialog stays in place, shows the updated server value or a refresh warning, and lets the operator press **Save** / confirm once more to proceed on `current_version`, or **Cancel** to refresh the table.

:::cards
- forms/validation | Validation | Pair partial `PATCH` payloads with `Resource::updateRules()` so non-overlapping edits merge cleanly.
- resources/scoping | Row scoping | Learn how `Resource::query($user)` gates both read queries and locked write transactions.
- panels/boot-checks | Boot checks | Review every startup rule verified by `Panel::check()`.
:::
