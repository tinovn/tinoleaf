---
title: Confirmation dialogs and modal forms
navTitle: Modals & forms
groupTitle: Custom actions
description: Configure confirmation dialogs, type-to-confirm prompts, mandatory audit reasons, and typed modal input forms for custom actions in Rust.
order: 60.5
---

A custom action without `.confirm*` and without `.field(...)` runs immediately on click. When an action needs confirmation or extra inputs, Tinoleaf opens `ActionDialog` with **Cancel** strictly before the primary action button, disables backdrop dismissal (`closeOnBackdrop={false}`) for forms and reasons, and preserves every typed value across `422` validation errors and CSRF refreshes.

## Three confirmation modes {#confirmation-modes}

| Method | Schema kind | When to use |
| --- | --- | --- |
| `.confirm(title, description)` | `confirm` | Standard state transitions needing a single confirmation |
| `.confirm_type_name(title, description)` | `type_name` | Destructive operations requiring the exact record or action name |
| `.confirm_reason(title, description, min_reason)` | `reason` | Audited actions requiring a reason (`min_reason` in `1..=500`, read via `ctx.reason`) |

Override footer button copy with `.confirm_label(...)` and `.cancel_label(...)`:

```rust check="Action,Color,ActionContext,ActionOutcome,make,color,confirm_reason,confirm_label,cancel_label,can_run,handle,warning"
Action::<Order, User>::make("void-order", "Void invoice")
    .color(Color::Danger)
    .confirm_reason(
        "Void this invoice?",
        "The reason is stored in the audit log.",
        10,
    )
    .confirm_label("Void invoice")
    .cancel_label("Close")
    .can_run(|user, _order| user.is_admin)
    .handle(|ctx: ActionContext<User>, order: Order| async move {
        let _reason = ctx.reason.as_deref().unwrap_or("");
        Ok(ActionOutcome::warning(format!("Voided #{}", order.code)))
    })
```

## Typed modal forms with `.input::<In>()` {#modal-forms}

When a dialog collects structured input, define an `Input` struct with `#[derive(Deserialize, ValidatesRequest)]`, call `.input::<In>()`, and declare fields with `make_untyped("<field_name>")`:

```rust check="Action,Textarea,Toggle,TextInput,Select,ActionOutcome,make,input,field,make_untyped,label,required,max_length,default,can_run,handle,warning"
Action::<Order, User>::make("cancel-order", "Cancel order")
    .input::<CancelOrderInput>()
    .confirm("Cancel order", "Provide a cancellation reason for audit history.")
    .field(
        Textarea::make_untyped("reason")
            .label("Cancellation reason")
            .required()
            .max_length(500),
    )
    .field(Toggle::make_untyped("restock").label("Restock inventory").default(true))
    .can_run(|user, _order| user.is_admin)
    .handle(|_ctx, order: Order, input: CancelOrderInput| async move {
        let _ = (&input.reason, input.restock);
        Ok(ActionOutcome::warning(format!("Cancelled #{}", order.code)))
    })
```

Every dialog-eligible field builder provides `make_untyped`: `TextInput`, `Textarea`, `Select`, `MultiSelect`, `CheckboxList`, `Radio`, `TagsInput`, `Toggle`, `NumberInput`, `MoneyInput`, `DatePicker`, `DateTimePicker`, and `JsonInput` (`FileUpload` and `Repeater` are disallowed in action dialogs). Relationship `Select` fields inside an action dialog automatically pass `?action=<name>&record=<key>` to `GET {path}/_options/{resource}/{field}`.

Dialog fields also support `.visible_when(..)` and `.disabled_when(..)` using the untyped `When` helpers (`When::eq_untyped`, `When::neq_untyped`, `When::is_in_untyped`, `When::not_in_untyped`, `When::filled_untyped`, `When::blank_untyped`). Because action dialogs have no stored record, hidden or locked fields ignore submitted values and fall back to their `.default(..)` (or empty when unset).

## Validation (`422`) and CSRF session refresh {#error-handling}

1. **Validation errors (`422`):** the dialog stays open with all typed input preserved, attaches red error messages to the exact fields, and focuses the first invalid field.
2. **CSRF token refresh (`session-refreshed`):** the renderer refreshes cookies via `GET _me`, never auto-retries the write, keeps all typed values, and shows an alert banner prompting the user to submit again.
3. **Server authorization order:** `can_run` always executes **before** validating `reason` and `data`, so unauthorized callers receive `403` rather than `422`.

:::cards
- actions/custom-actions | Custom actions | Declare `Action`, `HeaderAction`, and `BulkCustomAction`.
- forms/text-input | Form fields | Full field builder options usable inside action dialogs.
:::
