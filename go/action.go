package tinoleaf

import (
	"context"
	json "encoding/json/v2"
	"fmt"
	"maps"
	"math"
	"reflect"
	"time"

	"go.laravel.com/auth"
	"go.laravel.com/web"

	"github.com/tinovn/tinoleaf/go/schema"
)

// ActionContext is passed to custom action handlers: the request's context (for database queries and
// transactions), the signed-in user, panel locale, panel time zone, and any confirmed reason text.
type ActionContext[U any] struct {
	context.Context
	User     *U
	Locale   Locale
	Timezone *time.Location
	Reason   string
}

// ActionOutcome is returned by a custom action handler: a toast notification, an optional in-panel
// redirect page id (such as "orders"), and optional form field values to fill on the edit page.
type ActionOutcome struct {
	Status   schema.NotificationStatus
	Title    string
	Body     string
	Redirect string
	fillForm map[string]schema.FieldValue
}

// ActionSuccess creates a success outcome with title.
func ActionSuccess(title string) ActionOutcome {
	return ActionOutcome{Status: schema.NotificationSuccess, Title: title}
}

// ActionWarning creates a warning outcome with title.
func ActionWarning(title string) ActionOutcome {
	return ActionOutcome{Status: schema.NotificationWarning, Title: title}
}

// ActionDanger creates a danger outcome with title.
func ActionDanger(title string) ActionOutcome {
	return ActionOutcome{Status: schema.NotificationDanger, Title: title}
}

// ActionInfo creates an info outcome with title.
func ActionInfo(title string) ActionOutcome {
	return ActionOutcome{Status: schema.NotificationInfo, Title: title}
}

// WithBody adds a secondary description line to the outcome's toast notification.
func (o ActionOutcome) WithBody(body string) ActionOutcome {
	o.Body = body
	return o
}

// WithRedirect sets an in-panel page id to navigate to after the action succeeds (for example "orders").
func (o ActionOutcome) WithRedirect(pageID string) ActionOutcome {
	o.Redirect = pageID
	return o
}

// FillForm attaches form field values for the edit page to apply without saving.
// The server keeps fill_form only for single-record resource actions and drops any key that is not a
// declared field of the resource's form; bulk and list-header actions drop fill_form completely.
func (o ActionOutcome) FillForm(values map[string]any) ActionOutcome {
	if len(values) == 0 {
		o.fillForm = nil
		return o
	}
	out := make(map[string]schema.FieldValue, len(values))
	for k, v := range values {
		if fv, ok := toFieldValue(v); ok {
			out[k] = fv
		}
	}
	if len(out) == 0 {
		o.fillForm = nil
		return o
	}
	o.fillForm = out
	return o
}

func toFieldValue(v any) (schema.FieldValue, bool) {
	if v == nil {
		return schema.Null().FieldValue(), true
	}
	switch x := v.(type) {
	case schema.FieldValue:
		if x.IsZero() {
			return schema.Null().FieldValue(), true
		}
		return x, true
	case schema.Scalar:
		if x.IsZero() {
			return schema.Null().FieldValue(), true
		}
		return x.FieldValue(), true
	case string:
		return schema.String(x).FieldValue(), true
	case *string:
		if x == nil {
			return schema.Null().FieldValue(), true
		}
		return schema.String(*x).FieldValue(), true
	case bool:
		return schema.Bool(x).FieldValue(), true
	case *bool:
		if x == nil {
			return schema.Null().FieldValue(), true
		}
		return schema.Bool(*x).FieldValue(), true
	case int:
		return schema.Int(int64(x)).FieldValue(), true
	case int8:
		return schema.Int(int64(x)).FieldValue(), true
	case int16:
		return schema.Int(int64(x)).FieldValue(), true
	case int32:
		return schema.Int(int64(x)).FieldValue(), true
	case int64:
		return schema.Int(x).FieldValue(), true
	case uint:
		return schema.Int(int64(x)).FieldValue(), true
	case uint8:
		return schema.Int(int64(x)).FieldValue(), true
	case uint16:
		return schema.Int(int64(x)).FieldValue(), true
	case uint32:
		return schema.Int(int64(x)).FieldValue(), true
	case uint64:
		return schema.Int(int64(x)).FieldValue(), true
	case float32:
		f := float64(x)
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return schema.Null().FieldValue(), false
		}
		return schema.Float(f).FieldValue(), true
	case float64:
		if math.IsNaN(x) || math.IsInf(x, 0) {
			return schema.Null().FieldValue(), false
		}
		return schema.Float(x).FieldValue(), true
	case []string:
		return schema.Strings(x), true
	case []schema.RepeaterItem:
		return schema.RepeaterItems(x), true
	}
	b, err := json.Marshal(v)
	if err != nil {
		return schema.FieldValue{}, false
	}
	var fv schema.FieldValue
	if err := json.Unmarshal(b, &fv); err != nil {
		return schema.FieldValue{}, false
	}
	return fv, true
}

// Result converts the outcome into the wire schema.ActionResult.
func (o ActionOutcome) Result() schema.ActionResult {
	status := o.Status
	if status == "" {
		status = schema.NotificationSuccess
	}
	var fill map[string]schema.FieldValue
	if len(o.fillForm) > 0 {
		fill = maps.Clone(o.fillForm)
	}
	return schema.ActionResult{
		Notification: schema.Notification{
			Status: status,
			Title:  o.Title,
			Body:   o.Body,
		},
		Redirect: o.Redirect,
		FillForm: fill,
	}
}

// RowActionDef is a custom row action accepted by Table.Action: *Action[M, U] or *InputAction[In, M, U].
type RowActionDef interface {
	rowActionDef() *actionDef
}

// RecordAction is a typed single-record custom action accepted by both Table.Action and Resource.HeaderActions.
type RecordAction[M any, U auth.Authenticatable] interface {
	RowActionDef
	recordActionMarker(M, U)
}

// HeaderActionDef is a custom list-page header action accepted by Table.HeaderAction:
// *HeaderAction[U] or *InputHeaderAction[In, U].
type HeaderActionDef interface {
	headerActionDef() *actionDef
}

// BulkActionDef is a custom bulk action accepted by Table.BulkAction:
// *BulkAction[M, U] or *InputBulkAction[In, M, U].
type BulkActionDef interface {
	bulkActionDef() *actionDef
}

type actionSlot int

const (
	actionSlotRow actionSlot = iota
	actionSlotPageHeader
	actionSlotListHeader
	actionSlotBulk
)

func (s actionSlot) label() string {
	switch s {
	case actionSlotRow:
		return "row action"
	case actionSlotPageHeader:
		return "page header action"
	case actionSlotListHeader:
		return "list header action"
	case actionSlotBulk:
		return "bulk action"
	default:
		return "action"
	}
}

// actionBase stores the schema-level options shared by every custom action builder.
type actionBase struct {
	name         string
	label        string
	icon         schema.Icon
	color        schema.Color
	confirm      *schema.ActionConfirm
	minReasonSet bool
	minReason    int
	fields       []Field
	isLink       bool
	newTab       bool
}

func newActionBase(name, label string) actionBase {
	return actionBase{name: name, label: label}
}

func (b *actionBase) setConfirm(kind schema.ActionConfirmKind, title, description string, minReasonSet bool, minReason int) {
	var confirmLabel, cancelLabel string
	if b.confirm != nil {
		confirmLabel = b.confirm.ConfirmLabel
		cancelLabel = b.confirm.CancelLabel
	}
	b.confirm = &schema.ActionConfirm{
		Kind:         kind,
		Title:        title,
		Description:  description,
		ConfirmLabel: confirmLabel,
		CancelLabel:  cancelLabel,
		MinReason:    minReason,
	}
	b.minReasonSet = minReasonSet
	b.minReason = minReason
}

func (b *actionBase) ensureConfirm() *schema.ActionConfirm {
	if b.confirm == nil {
		b.confirm = &schema.ActionConfirm{
			Kind:  schema.ActionConfirmKindConfirm,
			Title: b.label,
		}
	}
	return b.confirm
}

func (b *actionBase) setConfirmLabel(label string) {
	b.ensureConfirm().ConfirmLabel = label
}

func (b *actionBase) setCancelLabel(label string) {
	b.ensureConfirm().CancelLabel = label
}

func (b *actionBase) setConfirmConfig(confirm schema.ActionConfirm) {
	c := confirm
	b.confirm = &c
	b.minReasonSet = c.MinReason != 0
	b.minReason = c.MinReason
}

func (b *actionBase) addField(field Field) {
	b.fields = append(b.fields, field)
}

func (b *actionBase) buildSchema(fields schema.Fields) schema.CustomAction {
	var confirm *schema.ActionConfirm
	if b.confirm != nil {
		c := *b.confirm
		confirm = &c
	}
	return schema.CustomAction{
		Name:    b.name,
		Label:   b.label,
		Icon:    b.icon,
		Color:   b.color,
		Confirm: confirm,
		Fields:  fields,
		Link:    b.isLink,
		NewTab:  b.newTab,
	}
}

// actionDef is what every custom action builder hands to Table or Resource for compilation at boot.
type actionDef struct {
	base         *actionBase
	modelType    reflect.Type // nil for list-page header actions
	userType     reflect.Type
	hasCanRun    bool
	hasHandle    bool
	url          *recordURLFunc
	newTab       bool
	newInput     func() any
	canRunRecord func(ctx context.Context, user any, record any) (bool, error)
	canRunHeader func(ctx context.Context, user any) (bool, error)
	runRecord    func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, record any, input any) (ActionOutcome, error)
	runBulk      func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, records any, input any) (ActionOutcome, error)
	runHeader    func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, input any) (ActionOutcome, error)
}

// compiledAction is a resolved custom action ready for schema emission, boot checks, and HTTP dispatch.
type compiledAction struct {
	slot         actionSlot
	name         string
	schema       schema.CustomAction
	fields       []compiledField
	modelType    reflect.Type
	userType     reflect.Type
	hasCanRun    bool
	hasHandle    bool
	url          *recordURLFunc
	newTab       bool
	minReasonSet bool
	minReason    int
	newInput     func() any
	canRunRecord func(ctx context.Context, user any, record any) (bool, error)
	canRunHeader func(ctx context.Context, user any) (bool, error)
	runRecord    func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, record any, input any) (ActionOutcome, error)
	runBulk      func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, records any, input any) (ActionOutcome, error)
	runHeader    func(ctx context.Context, user any, locale Locale, tz *time.Location, reason string, input any) (ActionOutcome, error)
}

func (a *compiledAction) isLink() bool { return a != nil && a.url != nil }

func compileAction(def *actionDef, slot actionSlot, r resolver) (*compiledAction, error) {
	if def == nil || def.base == nil {
		return nil, fmt.Errorf("%s: nil %s", r.where, slot.label())
	}
	fields, schemaFields, err := compileActionFields(def.base.fields, r)
	if err != nil {
		return nil, err
	}
	// The dialog input is validated nested under "data", where an Authorize method cannot run: who may
	// run the action is its CanRun.
	if def.newInput != nil && reflect.TypeOf(def.newInput()).Implements(reflect.TypeFor[interface{ Authorize(*web.Request) error }]()) {
		return nil, fmt.Errorf("%s: %s %q: its input type has an Authorize method; decide who may run the action with CanRun", r.where, slot.label(), def.base.name)
	}
	ca := &compiledAction{
		slot:         slot,
		name:         def.base.name,
		schema:       def.base.buildSchema(schemaFields),
		fields:       fields,
		modelType:    def.modelType,
		userType:     def.userType,
		hasCanRun:    def.hasCanRun,
		hasHandle:    def.hasHandle,
		url:          def.url,
		newTab:       def.newTab,
		minReasonSet: def.base.minReasonSet,
		minReason:    def.base.minReason,
		newInput:     def.newInput,
		canRunRecord: def.canRunRecord,
		canRunHeader: def.canRunHeader,
		runRecord:    def.runRecord,
		runBulk:      def.runBulk,
		runHeader:    def.runHeader,
	}
	return ca, nil
}

func compileActionFields(fields []Field, r resolver) ([]compiledField, schema.Fields, error) {
	if len(fields) == 0 {
		return nil, nil, nil
	}
	out := make([]compiledField, 0, len(fields))
	nodes := make(schema.Fields, 0, len(fields))
	for _, fl := range fields {
		if fl == nil {
			return nil, nil, fmt.Errorf("%s: nil action dialog field", r.where)
		}
		def := fl.fieldDef()
		var source column
		var name string
		if def.name != "" {
			name = def.name
			source = column{Name: def.name, Field: def.name}
		} else {
			if !r.proto.IsValid() {
				return nil, nil, fmt.Errorf("%s: action dialog fields must use NewInput* builders", r.where)
			}
			var err error
			source, err = r.field(def.ref)
			if err != nil {
				return nil, nil, err
			}
			name = source.Name
		}
		rel, err := r.relation(def.relation, source)
		if err != nil {
			return nil, nil, err
		}
		disabledWhen, conditionNonFinite, err := resolveCondition(def.disabledWhen, r, r.proto.IsValid())
		if err != nil {
			return nil, nil, err
		}
		visibleWhen, visibleCondNonFinite, err := resolveCondition(def.visibleWhen, r, r.proto.IsValid())
		if err != nil {
			return nil, nil, err
		}
		n := nodeName{
			Name:         name,
			Label:        defaultLabel(name),
			DisabledWhen: disabledWhen,
			VisibleWhen:  visibleWhen,
		}
		var compiledRep *compiledRepeater
		if def.repeater != nil {
			compiledRep = &compiledRepeater{}
		}
		cf := compiledField{
			name:                 n.Name,
			label:                resolveLabel(def.label, def.hasLabel, n.Label),
			source:               source,
			manyToMany:           def.manyToMany,
			relation:             rel,
			required:             def.required,
			disabled:             def.disabled,
			disabledWhen:         disabledWhen,
			conditionNonFinite:   conditionNonFinite,
			visibleWhen:          visibleWhen,
			visibleCondNonFinite: visibleCondNonFinite,
			jsonField:            def.jsonField,
			span:                 def.span,
			choices:              def.choices,
			optionsUsing:         def.optionsUsing,
			dependsOn:            def.dependsOn,
			validate:             def.validate,
			upload:               def.upload,
			repeater:             compiledRep,
			vnFormat:             def.vnFormat,
			phoneE164:            def.phoneE164,
			keepOnCreateAnother:  def.keepOnCreateAnother,
			node:                 def.build(n),
		}
		out = append(out, cf)
		nodes = append(nodes, cf.node)
	}
	return out, nodes, nil
}
