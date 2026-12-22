package tinoleaf

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"math"
	"reflect"
	"strconv"

	"github.com/tinovn/tinoleaf/go/schema"
)

// NumberLiteral is an integer or finite floating-point literal accepted by NumberInput.Min, Max, Step and
// Default.
type NumberLiteral interface {
	~int | ~int8 | ~int16 | ~int32 | ~int64 |
		~uint | ~uint8 | ~uint16 | ~uint32 | ~uint64 |
		~float32 | ~float64
}

// NumberInput is a numeric form field: NewNumberInput(&p.Stock).Min(0).Step(1).Suffix("cái").
type NumberInput struct {
	fieldBase
	min    *float64
	max    *float64
	step   *float64
	suffix string
}

// NewNumberInput returns a number field for an integer or floating-point model field pointer.
// It panics when field is nil.
func NewNumberInput[T NumberValue](field *T) *NumberInput {
	return buildNumberInput(newFieldBase(field))
}

// NewInputNumber returns an untyped number field for a custom action dialog.
func NewInputNumber(name, label string) *NumberInput {
	return buildNumberInput(newInputFieldBase(name, label))
}

func buildNumberInput(base fieldBase) *NumberInput {
	f := &NumberInput{fieldBase: base}
	f.def.build = func(n nodeName) schema.Field {
		return schema.NumberField{
			Name:                n.Name,
			Label:               f.resolvedLabel(n.Label),
			Required:            f.def.required,
			Disabled:            f.disabled,
			DisabledWhen:        n.DisabledWhen,
			VisibleWhen:         n.VisibleWhen,
			Hint:                f.hint,
			Placeholder:         f.placeholder,
			Span:                f.span,
			Default:             f.defaultVal,
			Min:                 cloneFloat64Ptr(f.min),
			Max:                 cloneFloat64Ptr(f.max),
			Step:                cloneFloat64Ptr(f.step),
			Suffix:              f.suffix,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *NumberInput) Label(label string) *NumberInput {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *NumberInput) Required() *NumberInput {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *NumberInput) Disabled() *NumberInput {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *NumberInput) DisabledWhen(cond Condition) *NumberInput {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *NumberInput) VisibleWhen(cond Condition) *NumberInput {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *NumberInput) Hint(hint string) *NumberInput {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the input.
func (f *NumberInput) Placeholder(placeholder string) *NumberInput {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *NumberInput) ColumnSpanFull() *NumberInput {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *NumberInput) ColumnSpan(n int) *NumberInput {
	f.setColumnSpan(n)
	return f
}

// Min sets the smallest value the field accepts; keep it aligned with server rules.
// It panics on NaN or infinity.
func (f *NumberInput) Min[N NumberLiteral](min N) *NumberInput {
	v := numberFloat(min)
	f.min = &v
	return f
}

// Max sets the largest value the field accepts; keep it aligned with server rules.
// It panics on NaN or infinity.
func (f *NumberInput) Max[N NumberLiteral](max N) *NumberInput {
	v := numberFloat(max)
	f.max = &v
	return f
}

// Step sets the increment added or subtracted by the input steppers, such as 1 or 0.5.
// It panics on NaN or infinity.
func (f *NumberInput) Step[N NumberLiteral](step N) *NumberInput {
	v := numberFloat(step)
	f.step = &v
	return f
}

// Suffix sets the unit shown after the number, such as "cái" or "kg".
func (f *NumberInput) Suffix(suffix string) *NumberInput {
	f.suffix = suffix
	return f
}

// Default sets the initial numeric value on the create form, keeping exact integer digits and formatting
// whole floats as integers. It panics on NaN or infinity.
func (f *NumberInput) Default[N NumberLiteral](value N) *NumberInput {
	f.defaultVal = numberScalar(value)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *NumberInput) KeepOnCreateAnother() *NumberInput {
	f.setKeepOnCreateAnother()
	return f
}

func checkFinite(v float64) {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		panic(fmt.Sprintf("tinoleaf: NumberInput takes a finite number, not %v; pass a finite int or float", v))
	}
}

func numberFloat[N NumberLiteral](n N) float64 {
	v := reflect.ValueOf(n)
	var f float64
	switch v.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		f = float64(v.Int())
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		f = float64(v.Uint())
	case reflect.Float32:
		f = v.Float()
		checkFinite(f)
		// Preserve float32's shortest decimal representation when widening to float64.
		if parsed, err := strconv.ParseFloat(string(jsontext.AppendFloat(nil, f, 32)), 64); err == nil {
			f = parsed
		}
	default:
		f = v.Float()
		checkFinite(f)
	}
	if f == 0 {
		return 0
	}
	return f
}

func numberScalar[N NumberLiteral](n N) schema.Scalar {
	v := reflect.ValueOf(n)
	switch v.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return schema.Int(v.Int())
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		u := v.Uint()
		if u <= math.MaxInt64 {
			return schema.Int(int64(u))
		}
		var s schema.Scalar
		if err := json.Unmarshal([]byte(strconv.FormatUint(u, 10)), &s); err != nil {
			panic(fmt.Sprintf("tinoleaf: invalid NumberInput literal %v: %v", n, err))
		}
		return s
	case reflect.Float32:
		f := v.Float()
		checkFinite(f)
		if math.Trunc(f) == f && math.Abs(f) < 9e15 {
			return schema.Int(int64(f))
		}
		var s schema.Scalar
		if err := json.Unmarshal(jsontext.AppendFloat(nil, f, 32), &s); err != nil {
			panic(fmt.Sprintf("tinoleaf: invalid NumberInput literal %v: %v", n, err))
		}
		return s
	default:
		f := v.Float()
		checkFinite(f)
		if math.Trunc(f) == f && math.Abs(f) < 9e15 {
			return schema.Int(int64(f))
		}
		return schema.Float(f)
	}
}

func cloneFloat64Ptr(p *float64) *float64 {
	if p == nil {
		return nil
	}
	v := *p
	return &v
}
