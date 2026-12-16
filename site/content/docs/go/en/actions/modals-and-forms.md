---
title: Confirmation dialogs and modal forms
navTitle: Modals & forms
groupTitle: Custom actions
description: Configure confirmation dialogs, type-to-confirm prompts, mandatory audit reasons, and typed WithInput modal forms for custom actions in Go.
order: 60.5
---

A custom action without `.Confirm*` and without `.Field(...)` executes immediately on click. When an action needs confirmation or extra inputs, Tinoleaf opens `ActionDialog` with **Cancel** strictly before the primary submit button, disables backdrop dismissal (`closeOnBackdrop={false}`) for forms and reasons, and keeps every typed value intact across `422` validation errors and CSRF refreshes.

## Three confirmation modes {#confirmation-modes}

| Method | Schema kind | When to use |
| --- | --- | --- |
| `.Confirm(title, description)` | `confirm` | Standard state transitions needing a single confirmation |
| `.ConfirmTypeName(title, description)` | `type_name` | Destructive operations requiring the exact record or action name |
| `.ConfirmReason(title, description, minReason)` | `reason` | Audited actions requiring a reason (`minReason` in `1..=500`, read from `ctx.Reason`) |

Override footer button copy with `.ConfirmLabel(...)` and `.CancelLabel(...)`:

```go check="NewAction,ColorDanger,ConfirmReason,ConfirmLabel,CancelLabel,CanRun,Handle,ActionContext,ActionOutcome,ActionWarning"
tinoleaf.NewAction[models.Order, models.User]("void-order", "Void invoice").
	Color(schema.ColorDanger).
	ConfirmReason(
		"Void this invoice?",
		"The reason is stored in the audit log.",
		10,
	).
	ConfirmLabel("Void invoice").
	CancelLabel("Close").
	CanRun(func(o *models.Order) auth.Ability[models.User] {
		return func(ctx context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin)
		}
	}).
	Handle(func(ctx tinoleaf.ActionContext[models.User], o *models.Order) (tinoleaf.ActionOutcome, error) {
		_ = ctx.Reason
		return tinoleaf.ActionWarning(fmt.Sprintf("Voided #%s", o.Code)), nil
	})
```

## Typed modal forms with `NewActionWithInput` {#modal-forms}

When a dialog collects structured input, use `NewActionWithInput[In, M, U]` (or `NewHeaderActionWithInput`, `NewBulkActionWithInput`) together with the `NewInput*` field builders:

```go check="NewActionWithInput,ColorDanger,Confirm,Field,NewInputTextarea,NewInputToggle,Required,MaxLength,Rows,Default,CanRun,Handle,ActionContext,ActionOutcome,ActionWarning"
tinoleaf.NewActionWithInput[CancelOrderInput, models.Order, models.User]("cancel-order", "Cancel order").
	Color(schema.ColorDanger).
	Confirm("Cancel order", "Provide a cancellation reason for audit history.").
	Field(
		tinoleaf.NewInputTextarea("reason", "Cancellation reason").
			Required().
			MaxLength(500).
			Rows(3),
	).
	Field(tinoleaf.NewInputToggle("restock", "Restock inventory").Default(true)).
	CanRun(func(o *models.Order) auth.Ability[models.User] {
		return func(ctx context.Context, u *models.User) error {
			return auth.Allow(u.IsAdmin)
		}
	}).
	Handle(func(ctx tinoleaf.ActionContext[models.User], o *models.Order, in CancelOrderInput) (tinoleaf.ActionOutcome, error) {
		_, _ = in.Reason, in.Restock
		return tinoleaf.ActionWarning(fmt.Sprintf("Cancelled #%s", o.Code)), nil
	})
```

Untyped field constructors for action dialogs include: `NewInputText`, `NewInputTextarea`, `NewInputSelect`, `NewInputToggle`, `NewInputNumber`, `NewInputMoney`, `NewInputDatePicker`, `NewInputDateTimePicker`, `NewInputMultiSelect`, `NewInputCheckboxList`, `NewInputRadio`, `NewInputTags`, and `NewInputJSON`. Relationship `NewInputSelect` fields inside an action dialog automatically pass `?action=<name>&record=<key>` to `GET {path}/_options/{resource}/{field}`.

## Conditional `VisibleWhen` and `DisabledWhen` in dialogs {#dialog-conditions}

Dialog fields support `.VisibleWhen(..)` and `.DisabledWhen(..)` using the untyped condition helpers (`WhenUntypedEq`, `WhenUntypedNeq`, `WhenUntypedIn`, `WhenUntypedNotIn`, `WhenUntypedFilled`, `WhenUntypedBlank`):

```go check="NewInputSelect,Option,Default,NewInputTextarea,VisibleWhen,WhenUntypedEq,NewInputText,DisabledWhen"
tinoleaf.NewInputSelect("mode", "Mode").
	Option("auto", "Automatic").
	Option("manual", "Manual").
	Default("auto")

tinoleaf.NewInputTextarea("note", "Note").
	VisibleWhen(tinoleaf.WhenUntypedEq("mode", "manual"))

tinoleaf.NewInputText("tag", "Default tag").
	Default("auto-tag").
	DisabledWhen(tinoleaf.WhenUntypedEq("mode", "auto"))
```

Because an action dialog has no stored record, the server evaluates `VisibleWhen` then `DisabledWhen` against submitted values merged with `.Default(..)` before validating `In`: hidden or locked fields substitute `.Default(..)` when declared or are omitted. `NewRepeater` is not allowed inside action dialogs.

## Validation (`422`) and CSRF session refresh {#error-handling}

1. **Validation errors (`422`):** the dialog stays open with all typed input preserved, attaches red error messages to the exact fields, and focuses the first invalid field.
2. **CSRF token refresh (`session-refreshed`):** the renderer refreshes cookies via `GET _me`, never auto-retries the write, keeps all typed values, and shows an alert banner prompting the user to submit again.
3. **Server authorization order:** `CanRun` always runs **before** validating `reason` and `data`, so unauthorized callers receive `403` rather than `422`.

:::cards
- actions/custom-actions | Custom actions | Declare `NewAction`, `NewHeaderAction`, and `NewBulkAction`.
- forms/text-input | Form fields | Full field builder options usable inside action dialogs.
:::
