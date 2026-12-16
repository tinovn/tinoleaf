package tinoleaf

import (
	"bytes"
	stdjson "encoding/json"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"reflect"
	"slices"
	"strings"

	"github.com/tinovn/tinoleaf/go/schema"
)

// isRepeaterColumnType reports whether t is an accepted JSON value column type for Repeater:
// encoding/json.RawMessage, *encoding/json.RawMessage, jsontext.Value, *jsontext.Value,
// or db.JSON[T] / *db.JSON[T] (where T is not a scalar string/number/bool). Plain string columns are rejected.
func isRepeaterColumnType(t reflect.Type) bool {
	if t == nil {
		return false
	}
	if t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	if t == rawMessageType || t == jsontextValType {
		return true
	}
	if t.Kind() == reflect.Struct && t.PkgPath() == "go.laravel.com/db" && strings.HasPrefix(t.Name(), "JSON[") {
		if inner, ok := t.FieldByName("V"); ok {
			it := inner.Type
			for it.Kind() == reflect.Pointer {
				it = it.Elem()
			}
			switch it.Kind() {
			case reflect.String, reflect.Bool,
				reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
				reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr,
				reflect.Float32, reflect.Float64:
				return false
			}
		}
		return true
	}
	return false
}

// Repeater is a repeatable list of structured sub-field items (up to 2 levels deep):
// NewRepeater(&p.OptionGroups).ItemKey("code").ItemLabel("name").LockField("locked").Field(...).
//
// Supported model column types: json.RawMessage, *json.RawMessage, jsontext.Value, *jsontext.Value,
// db.JSON[T], and *db.JSON[T] (plain string columns are rejected at boot).
// Reorderable defaults to true.
type Repeater struct {
	fieldBase
	rep          repeaterDef
	addLabel     string
	reorderable  bool
	collapsible  bool
	cloneable    bool
	defaultItems []schema.RepeaterItem
}

// NewRepeater returns a repeater form field bound to a JSON model column pointer.
// It panics when field is nil.
func NewRepeater[T any](field *T) *Repeater {
	return buildRepeater(newFieldBase(field), true)
}

// NewUntypedRepeater returns an untyped repeater field for nesting inside a parent Repeater.
func NewUntypedRepeater(name string) *Repeater {
	return buildRepeater(newInputFieldBase(name, ""), false)
}

func buildRepeater(base fieldBase, checkCol bool) *Repeater {
	f := &Repeater{
		fieldBase:   base,
		reorderable: true,
	}
	f.def.repeater = &f.rep
	if checkCol {
		f.def.validateCol = func(name string, col column) error {
			if !isRepeaterColumnType(col.Type) {
				return fmt.Errorf("repeater field `%s` uses unsupported column type `%s`; use json.RawMessage, *json.RawMessage, jsontext.Value, or db.JSON[T] (string columns are not accepted)", name, col.Type)
			}
			return nil
		}
	}
	f.def.build = func(n nodeName) schema.Field {
		var minPtr *int
		if f.rep.minItems != nil {
			v := *f.rep.minItems
			minPtr = &v
		}
		return schema.RepeaterField{
			Name:         n.Name,
			Label:        f.resolvedLabel(n.Label),
			Required:     f.def.required,
			Disabled:     f.disabled,
			DisabledWhen: n.DisabledWhen,
			VisibleWhen:  n.VisibleWhen,
			Hint:         f.hint,
			Span:         f.span,
			Default:      slices.Clone(f.defaultItems),
			Fields:       n.SubFields,
			AddLabel:     f.addLabel,
			ItemKey:      f.rep.itemKey,
			ItemLabel:    f.rep.itemLabel,
			LockField:    f.rep.lockField,
			Reorderable:  f.reorderable,
			Collapsible:  f.collapsible,
			Cloneable:    f.cloneable,
			MinItems:     minPtr,
			MaxItems:     f.rep.maxItems,
			Columns:      f.rep.columns,
		}
	}
	return f
}

// Label sets the label shown above the repeater. Default: derived from the column or field name.
func (f *Repeater) Label(label string) *Repeater {
	f.setLabel(label)
	return f
}

// Required requires at least 1 item on save.
func (f *Repeater) Required() *Repeater {
	f.setRequired()
	return f
}

// Disabled shows the repeater as read-only and ignores submitted changes on save.
func (f *Repeater) Disabled() *Repeater {
	f.setDisabled()
	return f
}

// DisabledWhen locks this repeater when cond holds on another field in the same scope.
func (f *Repeater) DisabledWhen(cond Condition) *Repeater {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this repeater only when cond holds on another field in the same scope.
func (f *Repeater) VisibleWhen(cond Condition) *Repeater {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the repeater.
func (f *Repeater) Hint(hint string) *Repeater {
	f.setHint(hint)
	return f
}

// ColumnSpanFull stretches the repeater across the entire row of a multi-column form or parent repeater.
func (f *Repeater) ColumnSpanFull() *Repeater {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the repeater across n columns (1..4).
func (f *Repeater) ColumnSpan(n int) *Repeater {
	f.setColumnSpan(n)
	return f
}

// Default sets the initial list of items on a create form or new parent item.
func (f *Repeater) Default(items ...schema.RepeaterItem) *Repeater {
	f.defaultItems = slices.Clone(items)
	return f
}

// Field appends a sub-field to each repeater item. Sub-fields must use untyped constructors.
func (f *Repeater) Field(field Field) *Repeater {
	f.rep.fields = append(f.rep.fields, field)
	return f
}

// AddLabel sets the label of the button that appends a new item.
func (f *Repeater) AddLabel(label string) *Repeater {
	f.addLabel = label
	return f
}

// ItemKey names the server-owned key inside each item used to match existing items on update.
func (f *Repeater) ItemKey(name string) *Repeater {
	f.rep.itemKey = name
	return f
}

// ItemLabel names a non-repeater sub-field shown as the heading of each item.
func (f *Repeater) ItemLabel(name string) *Repeater {
	f.rep.itemLabel = name
	return f
}

// LockField names the server-owned boolean flag inside each item preventing removal when true.
func (f *Repeater) LockField(name string) *Repeater {
	f.rep.lockField = name
	return f
}

// Reorderable enables or disables dragging and move buttons for items. Default: true.
func (f *Repeater) Reorderable(enabled bool) *Repeater {
	f.reorderable = enabled
	return f
}

// Collapsible enables or disables collapsing and expanding items. Default: false.
func (f *Repeater) Collapsible(enabled bool) *Repeater {
	f.collapsible = enabled
	return f
}

// Cloneable enables or disables cloning items. Default: false.
func (f *Repeater) Cloneable(enabled bool) *Repeater {
	f.cloneable = enabled
	return f
}

// MinItems sets the minimum number of items required on save (0..200).
func (f *Repeater) MinItems(n int) *Repeater {
	v := n
	f.rep.minItems = &v
	return f
}

// MaxItems sets the maximum number of items allowed on save (1..200). Default cap: 200.
func (f *Repeater) MaxItems(n int) *Repeater {
	f.rep.maxItems = n
	f.rep.hasMaxItems = true
	return f
}

// Columns lays sub-fields inside each item out in 1 (default) to 4 columns.
func (f *Repeater) Columns(n int) *Repeater {
	f.rep.columns = n
	f.rep.hasColumns = true
	return f
}

// readRepeaterFieldValue reads a model's JSON repeater column as a schema.FieldValue (JSON array or null).
func readRepeaterFieldValue(v reflect.Value) schema.FieldValue {
	raw, ok := extractRepeaterRawJSON(v)
	if !ok {
		return schema.Null().FieldValue()
	}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return schema.Null().FieldValue()
	}
	var fv schema.FieldValue
	if err := json.Unmarshal(trimmed, &fv); err != nil || !fv.IsArray() {
		return schema.Null().FieldValue()
	}
	return fv
}

func extractRepeaterRawJSON(v reflect.Value) ([]byte, bool) {
	if !v.IsValid() {
		return nil, false
	}
	if v.Kind() == reflect.Pointer {
		if v.IsNil() {
			return nil, false
		}
		v = v.Elem()
	}
	t := v.Type()
	switch {
	case t == rawMessageType:
		return []byte(v.Interface().(stdjson.RawMessage)), true
	case t == jsontextValType:
		return []byte(v.Interface().(jsontext.Value)), true
	case t.Kind() == reflect.Struct && t.PkgPath() == "go.laravel.com/db" && strings.HasPrefix(t.Name(), "JSON["):
		inner := v.FieldByName("V")
		if !inner.IsValid() {
			return nil, false
		}
		if (inner.Kind() == reflect.Interface || inner.Kind() == reflect.Pointer || inner.Kind() == reflect.Slice) && inner.IsNil() {
			return nil, false
		}
		if inner.Type() == rawMessageType {
			return []byte(inner.Interface().(stdjson.RawMessage)), true
		}
		if inner.Type() == jsontextValType {
			return []byte(inner.Interface().(jsontext.Value)), true
		}
		b, err := json.Marshal(inner.Interface())
		if err != nil {
			return nil, false
		}
		return b, true
	default:
		return nil, false
	}
}
