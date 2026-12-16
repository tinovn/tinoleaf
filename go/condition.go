package tinoleaf

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"math"
	"reflect"
	"slices"
	"strconv"
	"strings"

	"github.com/tinovn/tinoleaf/go/schema"
)

// ConditionScalar is a non-null scalar literal accepted by WhenEq, WhenNeq, WhenIn, and WhenNotIn.
type ConditionScalar interface {
	~bool | ~string |
		~int | ~int8 | ~int16 | ~int32 | ~int64 |
		~uint | ~uint8 | ~uint16 | ~uint32 | ~uint64 |
		~float32 | ~float64
}

// Condition describes when a form field is locked (DisabledWhen) or shown (VisibleWhen) based on
// another field in the same scope:
//
//	tinoleaf.NewMoneyInput(&p.SalePrice).
//		DisabledWhen(tinoleaf.WhenEq(&p.OnSale, false))
//
//	tinoleaf.NewTextarea(&p.HiddenReason).
//		VisibleWhen(tinoleaf.WhenEq(&p.IsVisible, false))
//
// Presence in the same scope, absence of disabled_when chaining or visible_when cycles, value type
// compatibility, and static option membership are checked when the panel boots.
type Condition struct {
	ref       fieldRef
	name      string // non-empty for WhenUntyped*
	op        schema.ConditionOp
	value     schema.ConditionValue
	values    []schema.ConditionValue
	nonFinite bool
}

// WhenEq matches when the target model field's JSON value equals value.
// It panics when field is nil.
func WhenEq[T any, V ConditionScalar](field *T, value V) Condition {
	return singleCondition(refOf(field), "", schema.ConditionOpEq, value)
}

// WhenNeq matches when the target model field's JSON value does not equal value (including blank/null).
// It panics when field is nil.
func WhenNeq[T any, V ConditionScalar](field *T, value V) Condition {
	return singleCondition(refOf(field), "", schema.ConditionOpNeq, value)
}

// WhenIn matches when the target model field's JSON value equals any item in values (1 to 50 items).
// It panics when field is nil.
func WhenIn[T any, V ConditionScalar](field *T, values ...V) Condition {
	return manyCondition(refOf(field), "", schema.ConditionOpIn, values)
}

// WhenNotIn matches when the target model field's JSON value equals none of values (1 to 50 items; true when blank/null).
// It panics when field is nil.
func WhenNotIn[T any, V ConditionScalar](field *T, values ...V) Condition {
	return manyCondition(refOf(field), "", schema.ConditionOpNotIn, values)
}

// WhenFilled matches when the target model field is non-null, a non-empty string, or a non-empty array.
// It panics when field is nil.
func WhenFilled[T any](field *T) Condition {
	return Condition{ref: refOf(field), op: schema.ConditionOpFilled}
}

// WhenBlank matches when the target model field is null, an empty/whitespace string, or an empty array.
// It panics when field is nil.
func WhenBlank[T any](field *T) Condition {
	return Condition{ref: refOf(field), op: schema.ConditionOpBlank}
}

// WhenUntypedEq matches when the named field's JSON value equals value (for repeater sub-fields and action dialogs).
func WhenUntypedEq[V ConditionScalar](name string, value V) Condition {
	return singleCondition(fieldRef{}, name, schema.ConditionOpEq, value)
}

// WhenUntypedNeq matches when the named field's JSON value does not equal value (including blank/null).
func WhenUntypedNeq[V ConditionScalar](name string, value V) Condition {
	return singleCondition(fieldRef{}, name, schema.ConditionOpNeq, value)
}

// WhenUntypedIn matches when the named field's JSON value equals any item in values (1 to 50 items).
func WhenUntypedIn[V ConditionScalar](name string, values ...V) Condition {
	return manyCondition(fieldRef{}, name, schema.ConditionOpIn, values)
}

// WhenUntypedNotIn matches when the named field's JSON value equals none of values (1 to 50 items; true when blank/null).
func WhenUntypedNotIn[V ConditionScalar](name string, values ...V) Condition {
	return manyCondition(fieldRef{}, name, schema.ConditionOpNotIn, values)
}

// WhenUntypedFilled matches when the named field is non-null, a non-empty string, or a non-empty array.
func WhenUntypedFilled(name string) Condition {
	return Condition{name: name, op: schema.ConditionOpFilled}
}

// WhenUntypedBlank matches when the named field is null, an empty/whitespace string, or an empty array.
func WhenUntypedBlank(name string) Condition {
	return Condition{name: name, op: schema.ConditionOpBlank}
}

func singleCondition[V ConditionScalar](ref fieldRef, name string, op schema.ConditionOp, value V) Condition {
	cv, ok := toConditionValue(value)
	return Condition{
		ref:       ref,
		name:      name,
		op:        op,
		value:     cv,
		nonFinite: !ok,
	}
}

func manyCondition[V ConditionScalar](ref fieldRef, name string, op schema.ConditionOp, values []V) Condition {
	out := make([]schema.ConditionValue, 0, len(values))
	nonFinite := false
	for _, item := range values {
		cv, ok := toConditionValue(item)
		if !ok {
			nonFinite = true
			continue
		}
		out = append(out, cv)
	}
	return Condition{
		ref:       ref,
		name:      name,
		op:        op,
		values:    out,
		nonFinite: nonFinite,
	}
}

func resolveCondition(cond *Condition, r resolver, allowTyped bool) (*schema.FieldCondition, bool, error) {
	if cond == nil {
		return nil, false, nil
	}
	var targetName string
	if cond.ref.valid() {
		if !allowTyped || !r.proto.IsValid() {
			return nil, false, fmt.Errorf("%s: condition uses a typed model field pointer where only untyped conditions (`WhenUntypedEq`, `WhenUntypedIn`, `WhenUntypedFilled`, …) are supported.", r.where)
		}
		targetCol, err := r.field(cond.ref)
		if err != nil {
			return nil, false, err
		}
		targetName = targetCol.Name
	} else {
		targetName = cond.name
	}
	var values []schema.ConditionValue
	if len(cond.values) > 0 {
		values = make([]schema.ConditionValue, len(cond.values))
		copy(values, cond.values)
	}
	return &schema.FieldCondition{
		Field:  targetName,
		Op:     cond.op,
		Value:  cond.value,
		Values: values,
	}, cond.nonFinite, nil
}

func toConditionValue[V ConditionScalar](v V) (schema.ConditionValue, bool) {
	rv := reflect.ValueOf(v)
	switch rv.Kind() {
	case reflect.Bool:
		return schema.ConditionBool(rv.Bool()), true
	case reflect.String:
		return schema.ConditionString(rv.String()), true
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return schema.ConditionInt(rv.Int()), true
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		u := rv.Uint()
		if u <= math.MaxInt64 {
			return schema.ConditionInt(int64(u)), true
		}
		var cv schema.ConditionValue
		if err := json.Unmarshal([]byte(strconv.FormatUint(u, 10)), &cv); err != nil {
			return schema.ConditionValue{}, false
		}
		return cv, true
	case reflect.Float32:
		f := rv.Float()
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return schema.ConditionValue{}, false
		}
		if math.Trunc(f) == f && math.Abs(f) < 9e15 {
			return schema.ConditionInt(int64(f)), true
		}
		if parsed, err := strconv.ParseFloat(string(jsontext.AppendFloat(nil, f, 32)), 64); err == nil {
			return schema.ConditionFloat(parsed), true
		}
		return schema.ConditionFloat(f), true
	default:
		f := rv.Float()
		if math.IsNaN(f) || math.IsInf(f, 0) {
			return schema.ConditionValue{}, false
		}
		if math.Trunc(f) == f && math.Abs(f) < 9e15 {
			return schema.ConditionInt(int64(f)), true
		}
		return schema.ConditionFloat(f), true
	}
}

// evalVisibility evaluates every field's visible_when in dependency order (boot checks guarantee
// there are no cycles). Hidden fields are marked true in the returned map and their value in state
// becomes JSON null before dependent conditions read them.
func evalVisibility(fields []compiledField, state map[string]jsontext.Value) map[string]bool {
	byName := make(map[string]*compiledField, len(fields))
	for i := range fields {
		byName[fields[i].name] = &fields[i]
	}
	hidden := make(map[string]bool, len(fields))
	done := make(map[string]bool, len(fields))
	var visit func(name string)
	visit = func(name string) {
		if done[name] {
			return
		}
		done[name] = true
		f, ok := byName[name]
		if !ok || f.visibleWhen == nil {
			return
		}
		if _, depInScope := byName[f.visibleWhen.Field]; depInScope {
			visit(f.visibleWhen.Field)
		}
		if !evaluateCondition(f.visibleWhen, state) {
			hidden[name] = true
			state[name] = jsontext.Value("null")
		}
	}
	for i := range fields {
		visit(fields[i].name)
	}
	return hidden
}

// evaluateCondition evaluates cond against the merged form state (schema/v1/http-contract.md §4).
func evaluateCondition(cond *schema.FieldCondition, state map[string]jsontext.Value) bool {
	actual, ok := state[cond.Field]
	if !ok || len(actual) == 0 {
		actual = jsontext.Value("null")
	}
	switch cond.Op {
	case schema.ConditionOpEq:
		return matchesConditionValue(actual, cond.Value)
	case schema.ConditionOpNeq:
		return !matchesConditionValue(actual, cond.Value)
	case schema.ConditionOpIn:
		for _, expected := range cond.Values {
			if matchesConditionValue(actual, expected) {
				return true
			}
		}
		return false
	case schema.ConditionOpNotIn:
		for _, expected := range cond.Values {
			if matchesConditionValue(actual, expected) {
				return false
			}
		}
		return true
	case schema.ConditionOpFilled:
		return !isBlankJSON(actual)
	case schema.ConditionOpBlank:
		return isBlankJSON(actual)
	default:
		return false
	}
}

// isBlankJSON reports whether raw is null, an empty/whitespace string, or an empty array.
// Booleans (including false), numbers (including 0) and objects are filled.
func isBlankJSON(raw jsontext.Value) bool {
	if len(raw) == 0 {
		return true
	}
	switch raw.Kind() {
	case 'n':
		return true
	case '"':
		var s string
		if err := json.Unmarshal(raw, &s); err != nil {
			return false
		}
		return strings.TrimSpace(s) == ""
	case '[':
		var items []jsontext.Value
		if err := json.Unmarshal(raw, &items); err != nil {
			return false
		}
		return len(items) == 0
	default:
		return false
	}
}

func matchesConditionValue(actual jsontext.Value, expected schema.ConditionValue) bool {
	if expected.IsZero() || len(actual) == 0 {
		return false
	}
	expRaw := expected.Raw()
	switch expected.Kind() {
	case 't', 'f':
		return actual.Kind() == expected.Kind()
	case '"':
		if actual.Kind() != '"' {
			return false
		}
		var a, b string
		return json.Unmarshal(actual, &a) == nil && json.Unmarshal(expRaw, &b) == nil && a == b
	case '0':
		if actual.Kind() != '0' {
			return false
		}
		return jsonNumbersEqual(string(actual), string(expRaw))
	default:
		return false
	}
}

func jsonNumbersEqual(a, b string) bool {
	ai, errA := strconv.ParseInt(a, 10, 64)
	bi, errB := strconv.ParseInt(b, 10, 64)
	if errA == nil && errB == nil {
		return ai == bi
	}
	au, errAU := strconv.ParseUint(a, 10, 64)
	bu, errBU := strconv.ParseUint(b, 10, 64)
	if errAU == nil && errBU == nil {
		return au == bu
	}
	af, errAF := strconv.ParseFloat(a, 64)
	bf, errBF := strconv.ParseFloat(b, 64)
	return errAF == nil && errBF == nil && af == bf
}

// fieldDefaultJSON extracts the serialized schema default of a form field node, if set.
func fieldDefaultJSON(node schema.Field) (jsontext.Value, bool) {
	switch f := node.(type) {
	case schema.TextField:
		return scalarDefaultJSON(f.Default)
	case schema.TextareaField:
		return scalarDefaultJSON(f.Default)
	case schema.SelectField:
		return scalarDefaultJSON(f.Default)
	case schema.ToggleField:
		return scalarDefaultJSON(f.Default)
	case schema.NumberField:
		return scalarDefaultJSON(f.Default)
	case schema.MoneyField:
		return scalarDefaultJSON(f.Default)
	case schema.DateField:
		return scalarDefaultJSON(f.Default)
	case schema.DatetimeField:
		return scalarDefaultJSON(f.Default)
	case schema.RadioField:
		return scalarDefaultJSON(f.Default)
	case schema.JSONField:
		return scalarDefaultJSON(f.Default)
	case schema.MultiSelectField:
		return fieldValueDefaultJSON(f.Default)
	case schema.CheckboxListField:
		return fieldValueDefaultJSON(f.Default)
	case schema.TagsField:
		return fieldValueDefaultJSON(f.Default)
	case schema.FileUploadField:
		return fieldValueDefaultJSON(f.Default)
	case schema.RepeaterField:
		if len(f.Default) == 0 {
			return nil, false
		}
		b, err := json.Marshal(f.Default)
		if err != nil {
			return nil, false
		}
		return jsontext.Value(b), true
	default:
		return nil, false
	}
}

func scalarDefaultJSON(s schema.Scalar) (jsontext.Value, bool) {
	if s.IsZero() {
		return nil, false
	}
	b, err := json.Marshal(s)
	if err != nil {
		return nil, false
	}
	return jsontext.Value(b), true
}

func fieldValueDefaultJSON(v schema.FieldValue) (jsontext.Value, bool) {
	if v.IsZero() {
		return nil, false
	}
	b, err := json.Marshal(v)
	if err != nil {
		return nil, false
	}
	return jsontext.Value(b), true
}

// ---------------------------------------------------------------------------
// Boot-time validation of disabled_when
// ---------------------------------------------------------------------------

type expectedCondType int

const (
	condTypeNone expectedCondType = iota
	condTypeBool
	condTypeNumber
	condTypeString
)

func (e expectedCondType) label() string {
	switch e {
	case condTypeBool:
		return "boolean"
	case condTypeNumber:
		return "number"
	case condTypeString:
		return "string"
	default:
		return "value"
	}
}

func (e expectedCondType) matches(v schema.ConditionValue) bool {
	switch e {
	case condTypeBool:
		return v.Kind() == 't' || v.Kind() == 'f'
	case condTypeNumber:
		return v.Kind() == '0'
	case condTypeString:
		return v.Kind() == '"'
	default:
		return false
	}
}

func condValueKindLabel(v schema.ConditionValue) string {
	switch v.Kind() {
	case 't', 'f':
		return "boolean"
	case '0':
		return "number"
	case '"':
		return "string"
	default:
		return "invalid value"
	}
}

func fieldKindName(node schema.Field) string {
	switch node.(type) {
	case schema.TextField:
		return "text"
	case schema.TextareaField:
		return "textarea"
	case schema.SelectField:
		return "select"
	case schema.ToggleField:
		return "toggle"
	case schema.NumberField:
		return "number"
	case schema.MoneyField:
		return "money"
	case schema.DateField:
		return "date"
	case schema.DatetimeField:
		return "datetime"
	case schema.MultiSelectField:
		return "multi_select"
	case schema.CheckboxListField:
		return "checkbox_list"
	case schema.RadioField:
		return "radio"
	case schema.TagsField:
		return "tags"
	case schema.FileUploadField:
		return "file_upload"
	case schema.JSONField:
		return "json"
	case schema.RepeaterField:
		return "repeater"
	default:
		return "unknown"
	}
}

func singleValueTargetType(node schema.Field) expectedCondType {
	switch node.(type) {
	case schema.ToggleField:
		return condTypeBool
	case schema.NumberField, schema.MoneyField:
		return condTypeNumber
	case schema.TextField, schema.TextareaField, schema.SelectField, schema.RadioField, schema.DateField, schema.DatetimeField:
		return condTypeString
	default:
		return condTypeNone
	}
}

func checkScopeConditions(where string, fields []compiledField, extraTargets map[string]expectedCondType) error {
	byName := make(map[string]*compiledField, len(fields))
	for i := range fields {
		byName[fields[i].name] = &fields[i]
	}
	checkOne := func(f *compiledField, cond *schema.FieldCondition, nonFinite bool, kindLabel string, isDisabled bool) error {
		name := f.name
		if isDisabled {
			if f.upload != nil {
				return fmt.Errorf("%s: field `%s` is a `FileUpload`, which does not support `DisabledWhen` yet; remove `.DisabledWhen(..)`.", where, name)
			}
			if f.manyToMany != "" {
				return fmt.Errorf("%s: field `%s` is a `belongs_to_many` `MultiSelect`, which does not support `DisabledWhen` yet; remove `.DisabledWhen(..)`.", where, name)
			}
		}
		if nonFinite {
			return fmt.Errorf("%s: field `%s` `%s` contains a non-finite number; pass a finite integer or float.", where, name, kindLabel)
		}
		if cond.Field == name {
			return fmt.Errorf("%s: field `%s` `%s` cannot target itself; point it at another field in the same scope.", where, name, kindLabel)
		}
		target, inFields := byName[cond.Field]
		extraType, inExtra := extraTargets[cond.Field]
		if !inFields && !inExtra {
			return fmt.Errorf("%s: field `%s` `%s` targets `%s`, which is not a field in this form. Add `%s` to the form or fix the target column.", where, name, kindLabel, cond.Field, cond.Field)
		}
		if isDisabled && inFields && target.disabledWhen != nil {
			return fmt.Errorf("%s: field `%s` `DisabledWhen` targets `%s`, which also has `DisabledWhen`; chaining is not supported. Point both fields at an independent field.", where, name, cond.Field)
		}
		switch cond.Op {
		case schema.ConditionOpFilled, schema.ConditionOpBlank:
			// Allowed on any target field kind.
		case schema.ConditionOpEq, schema.ConditionOpNeq, schema.ConditionOpIn, schema.ConditionOpNotIn:
			var expected expectedCondType
			var targetKind string
			var targetChoices []string
			if inFields {
				expected = singleValueTargetType(target.node)
				targetKind = fieldKindName(target.node)
				targetChoices = target.choices
			} else {
				expected = extraType
				targetKind = extraType.label()
			}
			if expected == condTypeNone {
				return fmt.Errorf("%s: field `%s` `%s` cannot use `%s` on `%s` (`%s`), which is not a single-value field; use `WhenFilled` / `WhenBlank` or target a single-value field.",
					where, name, kindLabel, cond.Op, cond.Field, targetKind)
			}
			var values []schema.ConditionValue
			if cond.Op == schema.ConditionOpEq || cond.Op == schema.ConditionOpNeq {
				if cond.Value.IsZero() {
					return fmt.Errorf("%s: field `%s` `%s` `%s` needs a comparison value.", where, name, kindLabel, cond.Op)
				}
				values = []schema.ConditionValue{cond.Value}
			} else {
				if len(cond.Values) < 1 || len(cond.Values) > 50 {
					return fmt.Errorf("%s: field `%s` `%s` `%s` needs 1 to 50 values (got %d).", where, name, kindLabel, cond.Op, len(cond.Values))
				}
				values = cond.Values
			}
			for _, v := range values {
				if !expected.matches(v) {
					return fmt.Errorf("%s: field `%s` `%s` compares `%s` (`%s`) against a %s; pass a %s.",
						where, name, kindLabel, cond.Field, targetKind, condValueKindLabel(v), expected.label())
				}
				if v.Kind() == '"' && len(targetChoices) > 0 {
					var s string
					if err := json.Unmarshal(v.Raw(), &s); err == nil && !slices.Contains(targetChoices, s) {
						return fmt.Errorf("%s: field `%s` `%s` compares `%s` against `%s`, which is not among its static options; pick a declared option value.",
							where, name, kindLabel, cond.Field, s)
					}
				}
			}
		}
		return nil
	}

	for i := range fields {
		f := &fields[i]
		if f.disabledWhen != nil {
			if err := checkOne(f, f.disabledWhen, f.conditionNonFinite, "DisabledWhen", true); err != nil {
				return err
			}
		}
		if f.visibleWhen != nil {
			if err := checkOne(f, f.visibleWhen, f.visibleCondNonFinite, "VisibleWhen", false); err != nil {
				return err
			}
		}
	}

	// Reject cycles in visible_when within this scope (3-color DFS; out-degree <= 1).
	color := make(map[string]uint8, len(fields))
	for i := range fields {
		start := fields[i].name
		if color[start] != 0 {
			continue
		}
		curr := start
		var stack []string
		for curr != "" {
			if color[curr] == 2 {
				break
			}
			if color[curr] == 1 {
				return fmt.Errorf("%s: `VisibleWhen` conditions form a cycle involving `%s`; break the dependency loop.", where, curr)
			}
			color[curr] = 1
			stack = append(stack, curr)
			f := byName[curr]
			if f == nil || f.visibleWhen == nil {
				break
			}
			if _, ok := byName[f.visibleWhen.Field]; !ok {
				break
			}
			curr = f.visibleWhen.Field
		}
		for _, node := range stack {
			color[node] = 2
		}
	}
	return nil
}
