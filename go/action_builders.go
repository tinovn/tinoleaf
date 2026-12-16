package tinoleaf

import (
	"context"
	"fmt"
	"reflect"
	"time"

	"go.laravel.com/auth"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Action is a custom single-record action without a typed dialog form input struct, placed on table rows
// (Table.Action) and/or view/edit page headers (Resource.HeaderActions).
type Action[M any, U auth.Authenticatable] struct {
	base   actionBase
	canRun func(*M) auth.Ability[U]
	handle func(ctx ActionContext[U], record *M) (ActionOutcome, error)
	url    *recordURLFunc
}

// NewAction returns a single-record custom action without a typed dialog input struct.
func NewAction[M any, U auth.Authenticatable](name, label string) *Action[M, U] {
	return &Action[M, U]{base: newActionBase(name, label)}
}

// Icon sets the two-tone icon shown on the button or row menu item.
func (a *Action[M, U]) Icon(icon schema.Icon) *Action[M, U] { a.base.icon = icon; return a }

// Color sets the semantic color of the action button or menu item.
func (a *Action[M, U]) Color(color schema.Color) *Action[M, U] { a.base.color = color; return a }

// Confirm configures a simple confirmation dialog shown before running the action.
func (a *Action[M, U]) Confirm(title, description string) *Action[M, U] {
	a.base.setConfirm(schema.ActionConfirmKindConfirm, title, description, false, 0)
	return a
}

// ConfirmTypeName requires typing the record name before confirming the action.
func (a *Action[M, U]) ConfirmTypeName(title, description string) *Action[M, U] {
	a.base.setConfirm(schema.ActionConfirmKindTypeName, title, description, false, 0)
	return a
}

// ConfirmReason requires entering a reason of at least minReason characters (1..=500) before confirming.
func (a *Action[M, U]) ConfirmReason(title, description string, minReason int) *Action[M, U] {
	a.base.setConfirm(schema.ActionConfirmKindReason, title, description, true, minReason)
	return a
}

// ConfirmLabel overrides the confirmation button label in the dialog.
func (a *Action[M, U]) ConfirmLabel(label string) *Action[M, U] {
	a.base.setConfirmLabel(label)
	return a
}

// CancelLabel overrides the cancel button label in the dialog.
func (a *Action[M, U]) CancelLabel(label string) *Action[M, U] {
	a.base.setCancelLabel(label)
	return a
}

// ConfirmConfig sets the full confirmation dialog configuration.
func (a *Action[M, U]) ConfirmConfig(confirm schema.ActionConfirm) *Action[M, U] {
	a.base.setConfirmConfig(confirm)
	return a
}

// Field appends a form field to the action's dialog.
func (a *Action[M, U]) Field(field Field) *Action[M, U] { a.base.addField(field); return a }

// CanRun sets the per-record policy deciding who may run this action. Required: omitting it stops startup.
func (a *Action[M, U]) CanRun(fn func(*M) auth.Ability[U]) *Action[M, U] { a.canRun = fn; return a }

// Handle sets the function executed when the action runs.
func (a *Action[M, U]) Handle(fn func(ctx ActionContext[U], record *M) (ActionOutcome, error)) *Action[M, U] {
	a.handle = fn
	return a
}

// URL turns this action into a plain <a href> link built from the record (returning "" hides the
// action on that record). Cannot be combined with Handle, Field, or Confirm*.
func (a *Action[M, U]) URL(fn func(*M) string) *Action[M, U] {
	a.url = makeRecordURL(fn)
	a.base.isLink = true
	return a
}

// NewTab opens a link action in a new browser tab. Requires URL(..) on the same action.
func (a *Action[M, U]) NewTab() *Action[M, U] {
	a.base.newTab = true
	return a
}

func (a *Action[M, U]) recordActionMarker(M, U) {}

func (a *Action[M, U]) rowActionDef() *actionDef {
	return &actionDef{
		base:      &a.base,
		modelType: reflect.TypeFor[M](),
		userType:  reflect.TypeFor[U](),
		hasCanRun: a.canRun != nil,
		hasHandle: a.handle != nil,
		url:       a.url,
		newTab:    a.base.newTab,
		canRunRecord: func(ctx context.Context, user any, record any) (bool, error) {
			if a.canRun == nil {
				return false, nil
			}
			return allowed(ctx, user.(*U), a.canRun(record.(*M)))
		},
		runRecord: func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, record any, _ any) (ActionOutcome, error) {
			if a.handle == nil {
				return ActionOutcome{}, fmt.Errorf("tinoleaf: custom action %q has no handler", a.base.name)
			}
			return a.handle(ActionContext[U]{
				Context:  ctx,
				User:     user.(*U),
				Locale:   locale,
				Timezone: tz,
				Reason:   reason,
			}, record.(*M))
		},
	}
}

// InputAction is a custom single-record action whose dialog form validates into In.
type InputAction[In any, M any, U auth.Authenticatable] struct {
	base   actionBase
	canRun func(*M) auth.Ability[U]
	handle func(ctx ActionContext[U], record *M, input In) (ActionOutcome, error)
}

// NewActionWithInput returns a single-record custom action whose dialog form validates into In.
func NewActionWithInput[In any, M any, U auth.Authenticatable](name, label string) *InputAction[In, M, U] {
	return &InputAction[In, M, U]{base: newActionBase(name, label)}
}

// Icon sets the two-tone icon shown on the button or row menu item.
func (a *InputAction[In, M, U]) Icon(icon schema.Icon) *InputAction[In, M, U] {
	a.base.icon = icon
	return a
}

// Color sets the semantic color of the action button or menu item.
func (a *InputAction[In, M, U]) Color(color schema.Color) *InputAction[In, M, U] {
	a.base.color = color
	return a
}

// Confirm configures a simple confirmation dialog shown alongside or before the form.
func (a *InputAction[In, M, U]) Confirm(title, description string) *InputAction[In, M, U] {
	a.base.setConfirm(schema.ActionConfirmKindConfirm, title, description, false, 0)
	return a
}

// ConfirmTypeName requires typing the record name before submitting.
func (a *InputAction[In, M, U]) ConfirmTypeName(title, description string) *InputAction[In, M, U] {
	a.base.setConfirm(schema.ActionConfirmKindTypeName, title, description, false, 0)
	return a
}

// ConfirmReason requires entering a reason of at least minReason characters (1..=500).
func (a *InputAction[In, M, U]) ConfirmReason(title, description string, minReason int) *InputAction[In, M, U] {
	a.base.setConfirm(schema.ActionConfirmKindReason, title, description, true, minReason)
	return a
}

// ConfirmLabel overrides the submit button label in the dialog.
func (a *InputAction[In, M, U]) ConfirmLabel(label string) *InputAction[In, M, U] {
	a.base.setConfirmLabel(label)
	return a
}

// CancelLabel overrides the cancel button label in the dialog.
func (a *InputAction[In, M, U]) CancelLabel(label string) *InputAction[In, M, U] {
	a.base.setCancelLabel(label)
	return a
}

// ConfirmConfig sets the full confirmation dialog configuration.
func (a *InputAction[In, M, U]) ConfirmConfig(confirm schema.ActionConfirm) *InputAction[In, M, U] {
	a.base.setConfirmConfig(confirm)
	return a
}

// Field appends a form field to the action's dialog.
func (a *InputAction[In, M, U]) Field(field Field) *InputAction[In, M, U] {
	a.base.addField(field)
	return a
}

// CanRun sets the per-record policy deciding who may run this action. Required: omitting it stops startup.
func (a *InputAction[In, M, U]) CanRun(fn func(*M) auth.Ability[U]) *InputAction[In, M, U] {
	a.canRun = fn
	return a
}

// Handle sets the function executed with the validated input In.
func (a *InputAction[In, M, U]) Handle(fn func(ctx ActionContext[U], record *M, input In) (ActionOutcome, error)) *InputAction[In, M, U] {
	a.handle = fn
	return a
}

func (a *InputAction[In, M, U]) recordActionMarker(M, U) {}

func (a *InputAction[In, M, U]) rowActionDef() *actionDef {
	return &actionDef{
		base:      &a.base,
		modelType: reflect.TypeFor[M](),
		userType:  reflect.TypeFor[U](),
		hasCanRun: a.canRun != nil,
		hasHandle: a.handle != nil,
		newInput:  func() any { return new(In) },
		canRunRecord: func(ctx context.Context, user any, record any) (bool, error) {
			if a.canRun == nil {
				return false, nil
			}
			return allowed(ctx, user.(*U), a.canRun(record.(*M)))
		},
		runRecord: func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, record any, input any) (ActionOutcome, error) {
			if a.handle == nil {
				return ActionOutcome{}, fmt.Errorf("tinoleaf: custom action %q has no handler", a.base.name)
			}
			var decoded In
			if ptr, ok := input.(*In); ok && ptr != nil {
				decoded = *ptr
			}
			return a.handle(ActionContext[U]{
				Context:  ctx,
				User:     user.(*U),
				Locale:   locale,
				Timezone: tz,
				Reason:   reason,
			}, record.(*M), decoded)
		},
	}
}

// HeaderAction is a list-page header custom action (not bound to a single record) without a typed input struct.
type HeaderAction[U auth.Authenticatable] struct {
	base   actionBase
	canRun auth.Ability[U]
	handle func(ctx ActionContext[U]) (ActionOutcome, error)
}

// NewHeaderAction returns a list-page header custom action without a typed dialog input struct.
func NewHeaderAction[U auth.Authenticatable](name, label string) *HeaderAction[U] {
	return &HeaderAction[U]{base: newActionBase(name, label)}
}

// Icon sets the two-tone icon shown on the header button.
func (a *HeaderAction[U]) Icon(icon schema.Icon) *HeaderAction[U] { a.base.icon = icon; return a }

// Color sets the semantic color of the header button.
func (a *HeaderAction[U]) Color(color schema.Color) *HeaderAction[U] { a.base.color = color; return a }

// Confirm configures a simple confirmation dialog.
func (a *HeaderAction[U]) Confirm(title, description string) *HeaderAction[U] {
	a.base.setConfirm(schema.ActionConfirmKindConfirm, title, description, false, 0)
	return a
}

// ConfirmTypeName requires typing the action label before confirming.
func (a *HeaderAction[U]) ConfirmTypeName(title, description string) *HeaderAction[U] {
	a.base.setConfirm(schema.ActionConfirmKindTypeName, title, description, false, 0)
	return a
}

// ConfirmReason requires entering a reason of at least minReason characters (1..=500).
func (a *HeaderAction[U]) ConfirmReason(title, description string, minReason int) *HeaderAction[U] {
	a.base.setConfirm(schema.ActionConfirmKindReason, title, description, true, minReason)
	return a
}

// ConfirmLabel overrides the confirmation button label in the dialog.
func (a *HeaderAction[U]) ConfirmLabel(label string) *HeaderAction[U] {
	a.base.setConfirmLabel(label)
	return a
}

// CancelLabel overrides the cancel button label in the dialog.
func (a *HeaderAction[U]) CancelLabel(label string) *HeaderAction[U] {
	a.base.setCancelLabel(label)
	return a
}

// ConfirmConfig sets the full confirmation dialog configuration.
func (a *HeaderAction[U]) ConfirmConfig(confirm schema.ActionConfirm) *HeaderAction[U] {
	a.base.setConfirmConfig(confirm)
	return a
}

// Field appends a form field to the action's dialog.
func (a *HeaderAction[U]) Field(field Field) *HeaderAction[U] { a.base.addField(field); return a }

// CanRun sets the policy deciding who may see and run this header action. Required: omitting it stops startup.
func (a *HeaderAction[U]) CanRun(ability auth.Ability[U]) *HeaderAction[U] {
	a.canRun = ability
	return a
}

// Handle sets the function executed when the header action runs.
func (a *HeaderAction[U]) Handle(fn func(ctx ActionContext[U]) (ActionOutcome, error)) *HeaderAction[U] {
	a.handle = fn
	return a
}

func (a *HeaderAction[U]) headerActionDef() *actionDef {
	return &actionDef{
		base:      &a.base,
		userType:  reflect.TypeFor[U](),
		hasCanRun: a.canRun != nil,
		hasHandle: a.handle != nil,
		canRunHeader: func(ctx context.Context, user any) (bool, error) {
			if a.canRun == nil {
				return false, nil
			}
			return allowed(ctx, user.(*U), a.canRun)
		},
		runHeader: func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, _ any) (ActionOutcome, error) {
			if a.handle == nil {
				return ActionOutcome{}, fmt.Errorf("tinoleaf: custom header action %q has no handler", a.base.name)
			}
			return a.handle(ActionContext[U]{
				Context:  ctx,
				User:     user.(*U),
				Locale:   locale,
				Timezone: tz,
				Reason:   reason,
			})
		},
	}
}

// InputHeaderAction is a list-page header custom action whose dialog form validates into In.
type InputHeaderAction[In any, U auth.Authenticatable] struct {
	base   actionBase
	canRun auth.Ability[U]
	handle func(ctx ActionContext[U], input In) (ActionOutcome, error)
}

// NewHeaderActionWithInput returns a list-page header custom action whose dialog form validates into In.
func NewHeaderActionWithInput[In any, U auth.Authenticatable](name, label string) *InputHeaderAction[In, U] {
	return &InputHeaderAction[In, U]{base: newActionBase(name, label)}
}

// Icon sets the two-tone icon shown on the header button.
func (a *InputHeaderAction[In, U]) Icon(icon schema.Icon) *InputHeaderAction[In, U] {
	a.base.icon = icon
	return a
}

// Color sets the semantic color of the header button.
func (a *InputHeaderAction[In, U]) Color(color schema.Color) *InputHeaderAction[In, U] {
	a.base.color = color
	return a
}

// Confirm configures a simple confirmation dialog.
func (a *InputHeaderAction[In, U]) Confirm(title, description string) *InputHeaderAction[In, U] {
	a.base.setConfirm(schema.ActionConfirmKindConfirm, title, description, false, 0)
	return a
}

// ConfirmTypeName requires typing the action label before submitting.
func (a *InputHeaderAction[In, U]) ConfirmTypeName(title, description string) *InputHeaderAction[In, U] {
	a.base.setConfirm(schema.ActionConfirmKindTypeName, title, description, false, 0)
	return a
}

// ConfirmReason requires entering a reason of at least minReason characters (1..=500).
func (a *InputHeaderAction[In, U]) ConfirmReason(title, description string, minReason int) *InputHeaderAction[In, U] {
	a.base.setConfirm(schema.ActionConfirmKindReason, title, description, true, minReason)
	return a
}

// ConfirmLabel overrides the submit button label in the dialog.
func (a *InputHeaderAction[In, U]) ConfirmLabel(label string) *InputHeaderAction[In, U] {
	a.base.setConfirmLabel(label)
	return a
}

// CancelLabel overrides the cancel button label in the dialog.
func (a *InputHeaderAction[In, U]) CancelLabel(label string) *InputHeaderAction[In, U] {
	a.base.setCancelLabel(label)
	return a
}

// ConfirmConfig sets the full confirmation dialog configuration.
func (a *InputHeaderAction[In, U]) ConfirmConfig(confirm schema.ActionConfirm) *InputHeaderAction[In, U] {
	a.base.setConfirmConfig(confirm)
	return a
}

// Field appends a form field to the action's dialog.
func (a *InputHeaderAction[In, U]) Field(field Field) *InputHeaderAction[In, U] {
	a.base.addField(field)
	return a
}

// CanRun sets the policy deciding who may see and run this header action. Required: omitting it stops startup.
func (a *InputHeaderAction[In, U]) CanRun(ability auth.Ability[U]) *InputHeaderAction[In, U] {
	a.canRun = ability
	return a
}

// Handle sets the function executed with the validated input In.
func (a *InputHeaderAction[In, U]) Handle(fn func(ctx ActionContext[U], input In) (ActionOutcome, error)) *InputHeaderAction[In, U] {
	a.handle = fn
	return a
}

func (a *InputHeaderAction[In, U]) headerActionDef() *actionDef {
	return &actionDef{
		base:      &a.base,
		userType:  reflect.TypeFor[U](),
		hasCanRun: a.canRun != nil,
		hasHandle: a.handle != nil,
		newInput:  func() any { return new(In) },
		canRunHeader: func(ctx context.Context, user any) (bool, error) {
			if a.canRun == nil {
				return false, nil
			}
			return allowed(ctx, user.(*U), a.canRun)
		},
		runHeader: func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, input any) (ActionOutcome, error) {
			if a.handle == nil {
				return ActionOutcome{}, fmt.Errorf("tinoleaf: custom header action %q has no handler", a.base.name)
			}
			var decoded In
			if ptr, ok := input.(*In); ok && ptr != nil {
				decoded = *ptr
			}
			return a.handle(ActionContext[U]{
				Context:  ctx,
				User:     user.(*U),
				Locale:   locale,
				Timezone: tz,
				Reason:   reason,
			}, decoded)
		},
	}
}

// BulkAction is a custom bulk action running on selected rows without a typed dialog input struct.
type BulkAction[M any, U auth.Authenticatable] struct {
	base   actionBase
	canRun func(*M) auth.Ability[U]
	handle func(ctx ActionContext[U], records []*M) (ActionOutcome, error)
}

// NewBulkAction returns a bulk custom action without a typed dialog input struct.
func NewBulkAction[M any, U auth.Authenticatable](name, label string) *BulkAction[M, U] {
	return &BulkAction[M, U]{base: newActionBase(name, label)}
}

// Icon sets the two-tone icon shown on the bulk action button.
func (a *BulkAction[M, U]) Icon(icon schema.Icon) *BulkAction[M, U] { a.base.icon = icon; return a }

// Color sets the semantic color of the bulk action button.
func (a *BulkAction[M, U]) Color(color schema.Color) *BulkAction[M, U] {
	a.base.color = color
	return a
}

// Confirm configures a simple confirmation dialog.
func (a *BulkAction[M, U]) Confirm(title, description string) *BulkAction[M, U] {
	a.base.setConfirm(schema.ActionConfirmKindConfirm, title, description, false, 0)
	return a
}

// ConfirmTypeName requires typing the action label before confirming.
func (a *BulkAction[M, U]) ConfirmTypeName(title, description string) *BulkAction[M, U] {
	a.base.setConfirm(schema.ActionConfirmKindTypeName, title, description, false, 0)
	return a
}

// ConfirmReason requires entering a reason of at least minReason characters (1..=500).
func (a *BulkAction[M, U]) ConfirmReason(title, description string, minReason int) *BulkAction[M, U] {
	a.base.setConfirm(schema.ActionConfirmKindReason, title, description, true, minReason)
	return a
}

// ConfirmLabel overrides the confirmation button label in the dialog.
func (a *BulkAction[M, U]) ConfirmLabel(label string) *BulkAction[M, U] {
	a.base.setConfirmLabel(label)
	return a
}

// CancelLabel overrides the cancel button label in the dialog.
func (a *BulkAction[M, U]) CancelLabel(label string) *BulkAction[M, U] {
	a.base.setCancelLabel(label)
	return a
}

// ConfirmConfig sets the full confirmation dialog configuration.
func (a *BulkAction[M, U]) ConfirmConfig(confirm schema.ActionConfirm) *BulkAction[M, U] {
	a.base.setConfirmConfig(confirm)
	return a
}

// Field appends a form field to the action's dialog.
func (a *BulkAction[M, U]) Field(field Field) *BulkAction[M, U] { a.base.addField(field); return a }

// CanRun sets the per-record policy deciding which selected records enter Handle. Required: omitting it stops startup.
func (a *BulkAction[M, U]) CanRun(fn func(*M) auth.Ability[U]) *BulkAction[M, U] {
	a.canRun = fn
	return a
}

// Handle sets the batch handler executed with the permitted records.
func (a *BulkAction[M, U]) Handle(fn func(ctx ActionContext[U], records []*M) (ActionOutcome, error)) *BulkAction[M, U] {
	a.handle = fn
	return a
}

func (a *BulkAction[M, U]) bulkActionDef() *actionDef {
	return &actionDef{
		base:      &a.base,
		modelType: reflect.TypeFor[M](),
		userType:  reflect.TypeFor[U](),
		hasCanRun: a.canRun != nil,
		hasHandle: a.handle != nil,
		canRunRecord: func(ctx context.Context, user any, record any) (bool, error) {
			if a.canRun == nil {
				return false, nil
			}
			return allowed(ctx, user.(*U), a.canRun(record.(*M)))
		},
		runBulk: func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, records any, _ any) (ActionOutcome, error) {
			if a.handle == nil {
				return ActionOutcome{}, fmt.Errorf("tinoleaf: custom bulk action %q has no handler", a.base.name)
			}
			return a.handle(ActionContext[U]{
				Context:  ctx,
				User:     user.(*U),
				Locale:   locale,
				Timezone: tz,
				Reason:   reason,
			}, records.([]*M))
		},
	}
}

// InputBulkAction is a custom bulk action whose dialog form validates into In.
type InputBulkAction[In any, M any, U auth.Authenticatable] struct {
	base   actionBase
	canRun func(*M) auth.Ability[U]
	handle func(ctx ActionContext[U], records []*M, input In) (ActionOutcome, error)
}

// NewBulkActionWithInput returns a bulk custom action whose dialog form validates into In.
func NewBulkActionWithInput[In any, M any, U auth.Authenticatable](name, label string) *InputBulkAction[In, M, U] {
	return &InputBulkAction[In, M, U]{base: newActionBase(name, label)}
}

// Icon sets the two-tone icon shown on the bulk action button.
func (a *InputBulkAction[In, M, U]) Icon(icon schema.Icon) *InputBulkAction[In, M, U] {
	a.base.icon = icon
	return a
}

// Color sets the semantic color of the bulk action button.
func (a *InputBulkAction[In, M, U]) Color(color schema.Color) *InputBulkAction[In, M, U] {
	a.base.color = color
	return a
}

// Confirm configures a simple confirmation dialog.
func (a *InputBulkAction[In, M, U]) Confirm(title, description string) *InputBulkAction[In, M, U] {
	a.base.setConfirm(schema.ActionConfirmKindConfirm, title, description, false, 0)
	return a
}

// ConfirmTypeName requires typing the action label before submitting.
func (a *InputBulkAction[In, M, U]) ConfirmTypeName(title, description string) *InputBulkAction[In, M, U] {
	a.base.setConfirm(schema.ActionConfirmKindTypeName, title, description, false, 0)
	return a
}

// ConfirmReason requires entering a reason of at least minReason characters (1..=500).
func (a *InputBulkAction[In, M, U]) ConfirmReason(title, description string, minReason int) *InputBulkAction[In, M, U] {
	a.base.setConfirm(schema.ActionConfirmKindReason, title, description, true, minReason)
	return a
}

// ConfirmLabel overrides the submit button label in the dialog.
func (a *InputBulkAction[In, M, U]) ConfirmLabel(label string) *InputBulkAction[In, M, U] {
	a.base.setConfirmLabel(label)
	return a
}

// CancelLabel overrides the cancel button label in the dialog.
func (a *InputBulkAction[In, M, U]) CancelLabel(label string) *InputBulkAction[In, M, U] {
	a.base.setCancelLabel(label)
	return a
}

// ConfirmConfig sets the full confirmation dialog configuration.
func (a *InputBulkAction[In, M, U]) ConfirmConfig(confirm schema.ActionConfirm) *InputBulkAction[In, M, U] {
	a.base.setConfirmConfig(confirm)
	return a
}

// Field appends a form field to the action's dialog.
func (a *InputBulkAction[In, M, U]) Field(field Field) *InputBulkAction[In, M, U] {
	a.base.addField(field)
	return a
}

// CanRun sets the per-record policy deciding which selected records enter Handle. Required: omitting it stops startup.
func (a *InputBulkAction[In, M, U]) CanRun(fn func(*M) auth.Ability[U]) *InputBulkAction[In, M, U] {
	a.canRun = fn
	return a
}

// Handle sets the batch handler executed with the permitted records and validated input In.
func (a *InputBulkAction[In, M, U]) Handle(fn func(ctx ActionContext[U], records []*M, input In) (ActionOutcome, error)) *InputBulkAction[In, M, U] {
	a.handle = fn
	return a
}

func (a *InputBulkAction[In, M, U]) bulkActionDef() *actionDef {
	return &actionDef{
		base:      &a.base,
		modelType: reflect.TypeFor[M](),
		userType:  reflect.TypeFor[U](),
		hasCanRun: a.canRun != nil,
		hasHandle: a.handle != nil,
		newInput:  func() any { return new(In) },
		canRunRecord: func(ctx context.Context, user any, record any) (bool, error) {
			if a.canRun == nil {
				return false, nil
			}
			return allowed(ctx, user.(*U), a.canRun(record.(*M)))
		},
		runBulk: func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, records any, input any) (ActionOutcome, error) {
			if a.handle == nil {
				return ActionOutcome{}, fmt.Errorf("tinoleaf: custom bulk action %q has no handler", a.base.name)
			}
			var decoded In
			if ptr, ok := input.(*In); ok && ptr != nil {
				decoded = *ptr
			}
			return a.handle(ActionContext[U]{
				Context:  ctx,
				User:     user.(*U),
				Locale:   locale,
				Timezone: tz,
				Reason:   reason,
			}, records.([]*M), decoded)
		},
	}
}
