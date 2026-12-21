---
title: Confirmation dialogs and modal forms
navTitle: Modals & forms
groupTitle: Custom actions
description: Configure confirmation dialogs, type-to-confirm prompts, mandatory audit reasons, and modal forms with field and rules for custom actions in PHP.
order: 60.5
---

A custom action without `->confirm*` and without `->field(...)` executes immediately on click. When an action needs confirmation or extra inputs, Tinoleaf opens `ActionDialog` with **Cancel** strictly before the primary submit button, disables backdrop dismissal (`closeOnBackdrop={false}`) for forms and reasons, and keeps every typed value intact across `422` validation errors and CSRF refreshes.

## Three confirmation modes {#confirmation-modes}

| Method | Schema kind | When to use |
| --- | --- | --- |
| `->confirm($title, $description)` | `confirm` | Standard state transitions needing a single confirmation |
| `->confirmTypeName($title, $description)` | `type_name` | Destructive operations requiring the exact record or action name |
| `->confirmReason($title, $description, $minReason)` | `reason` | Audited actions requiring a reason (`$minReason` in `1..500`, read from `$ctx->reason`) |

Override footer button copy with `->confirmLabel(...)` and `->cancelLabel(...)`:

```php check="Action,Color,confirmReason,confirmLabel,cancelLabel,canRun,handle,ActionContext,ActionOutcome,warning"
Action::make('void-order', 'Void invoice')
    ->color(Color::Danger)
    ->confirmReason(
        'Void this invoice?',
        'The reason is stored in the audit log.',
        10,
    )
    ->confirmLabel('Void invoice')
    ->cancelLabel('Close')
    ->canRun(static fn (User $user, Order $order): bool => (bool) $user->is_admin)
    ->handle(static function (ActionContext $ctx, Order $order): ActionOutcome {
        $reason = $ctx->reason;

        return ActionOutcome::warning("Voided #{$order->code}");
    });
```

## Modal forms with `field` and `rules` {#modal-forms}

When a dialog collects structured input, attach standard builders from `Tinoleaf\Forms\Components\*` via `->field(...)` (or `->fields([...])`) and declare Laravel Validator rules via `->rules([...])` directly on `Action`, `HeaderAction`, or `BulkAction`:

```php check="Action,Color,confirm,field,rules,Textarea,Toggle,required,maxLength,rows,default,canRun,handle,ActionContext,ActionOutcome,warning"
Action::make('cancel-order', 'Cancel order')
    ->color(Color::Danger)
    ->confirm('Cancel order', 'Provide a cancellation reason for audit history.')
    ->field(
        Textarea::make('reason')
            ->label('Cancellation reason')
            ->required()
            ->maxLength(500)
            ->rows(3),
    )
    ->field(Toggle::make('restock')->label('Restock inventory')->default(true))
    ->rules([
        'reason' => ['required', 'string', 'min:10', 'max:500'],
        'restock' => ['sometimes', 'boolean'],
    ])
    ->canRun(static fn (User $user, Order $order): bool => (bool) $user->is_admin)
    ->handle(static function (ActionContext $ctx, Order $order, array $data): ActionOutcome {
        $reason = (string) ($data['reason'] ?? '');
        $restock = (bool) ($data['restock'] ?? false);

        return ActionOutcome::warning("Cancelled #{$order->code}");
    });
```

Thirteen field builders work inside action dialogs: `TextInput`, `Textarea`, `Select`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, `DateTimePicker`, `MultiSelect`, `CheckboxList`, `Radio`, `TagsInput`, and `JsonInput`. Relationship `Select` fields inside an action dialog automatically pass `?action=<name>&record=<key>` to `GET {path}/_options/{resource}/{field}`. `FileUpload` and `Repeater` are not allowed inside action dialogs.

## Conditional `visibleWhen` and `disabledWhen` in dialogs {#dialog-conditions}

Dialog fields support `->visibleWhen(..)` and `->disabledWhen(..)` using `Condition` (`Condition::eq`, `Condition::neq`, `Condition::in`, `Condition::notIn`, `Condition::filled`, `Condition::blank`):

```php check="Select,option,default,Textarea,visibleWhen,Condition,TextInput,disabledWhen"
Select::make('mode')
    ->label('Mode')
    ->option('auto', 'Automatic')
    ->option('manual', 'Manual')
    ->default('auto');

Textarea::make('note')
    ->label('Note')
    ->visibleWhen(Condition::eq('mode', 'manual'));

TextInput::make('tag')
    ->label('Default tag')
    ->default('auto-tag')
    ->disabledWhen(Condition::eq('mode', 'auto'));
```

Because an action dialog has no stored record, the server evaluates `visibleWhen` then `disabledWhen` against submitted values merged with `->default(..)` before running `Validator`: hidden or locked fields substitute `->default(..)` when declared or are omitted.

## Validation (`422`) and CSRF session refresh {#error-handling}

1. **Validation errors (`422`):** the dialog stays open with all typed input preserved, attaches red error messages to the exact fields, and focuses the first invalid field.
2. **CSRF token refresh (`session-refreshed`):** the renderer refreshes cookies via `GET _me`, never auto-retries the write, keeps all typed values, and shows an alert banner prompting the user to submit again.
3. **Server authorization order:** `canRun` always runs **before** validating `reason` and `data`, so unauthorized callers receive `403` rather than `422`.

:::cards
- actions/custom-actions | Custom actions | Declare `Action`, `HeaderAction`, and `BulkAction`.
- forms/text-input | Form fields | Full field builder options usable inside action dialogs.
:::
