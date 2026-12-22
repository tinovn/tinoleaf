package tinoleaf

import (
	"bytes"
	stdjson "encoding/json"
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"errors"
	"fmt"
	"reflect"
	"strings"

	"github.com/tinovn/tinoleaf/go/schema"
)

// MaxJSONBytes is the maximum UTF-8 byte length accepted for a JSONInput field value (schema/v1/http-contract.md §4).
const MaxJSONBytes = 65536

var (
	rawMessageType  = reflect.TypeFor[stdjson.RawMessage]()
	jsontextValType = reflect.TypeFor[jsontext.Value]()
)

// isJSONColumnType reports whether t is an accepted model column type for JSONInput and JSONEntry:
// string, *string, encoding/json.RawMessage, *encoding/json.RawMessage, jsontext.Value, *jsontext.Value,
// or db.JSON[T] / *db.JSON[T].
func isJSONColumnType(t reflect.Type) bool {
	if t == nil {
		return false
	}
	if t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	if t == rawMessageType || t == jsontextValType {
		return true
	}
	if t.Kind() == reflect.String {
		return true
	}
	return t.Kind() == reflect.Struct && t.PkgPath() == "go.laravel.com/db" && strings.HasPrefix(t.Name(), "JSON[")
}

// JSONInput is a monospace JSON text form field: NewJSONInput(&p.Specs).Rows(8).
//
// Supported model field types: string, *string, json.RawMessage, *json.RawMessage, jsontext.Value,
// *jsontext.Value, db.JSON[T], and *db.JSON[T] (checked at boot). Values are exchanged over HTTP as JSON
// text strings (at most 65536 UTF-8 bytes), validated on save, compacted before passing to Create/Update,
// and returned formatted with 2-space indentation on read.
type JSONInput struct {
	fieldBase
	rows    int
	hasRows bool
}

// NewJSONInput returns a JSON text field bound to a JSON or string model field pointer.
// It panics when field is nil.
func NewJSONInput[T any](field *T) *JSONInput {
	return buildJSONInput(newFieldBase(field), true)
}

// NewInputJSON returns an untyped JSON text field for a custom action dialog.
func NewInputJSON(name, label string) *JSONInput {
	return buildJSONInput(newInputFieldBase(name, label), false)
}

func buildJSONInput(base fieldBase, checkCol bool) *JSONInput {
	f := &JSONInput{fieldBase: base}
	f.def.jsonField = true
	if checkCol {
		f.def.validateCol = func(name string, col column) error {
			if !isJSONColumnType(col.Type) {
				return fmt.Errorf("json field `%s` uses unsupported column type `%s`; use string, *string, json.RawMessage, *json.RawMessage, jsontext.Value, or db.JSON[T]", name, col.Type)
			}
			return nil
		}
	}
	f.def.validate = func(name string) error {
		if f.hasRows && (f.rows < 4 || f.rows > 30) {
			return fmt.Errorf("json field `%s` Rows(%d) must be between 4 and 30", name, f.rows)
		}
		if !f.defaultVal.IsZero() {
			raw, ok := scalarDefaultJSON(f.defaultVal)
			if ok && raw.Kind() == '"' {
				var text string
				if err := json.Unmarshal(raw, &text); err == nil {
					if len(text) > MaxJSONBytes {
						return fmt.Errorf("json field `%s` Default exceeds %d bytes", name, MaxJSONBytes)
					}
					if strings.TrimSpace(text) != "" {
						if _, msg := validateJSONText(En, text); msg != "" {
							return fmt.Errorf("json field `%s` Default is not valid JSON; fix `.Default(..)`", name)
						}
					}
				}
			}
		}
		return nil
	}
	f.def.build = func(n nodeName) schema.Field {
		return schema.JSONField{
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
			Rows:                f.rows,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *JSONInput) Label(label string) *JSONInput {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *JSONInput) Required() *JSONInput {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *JSONInput) Disabled() *JSONInput {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *JSONInput) DisabledWhen(cond Condition) *JSONInput {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *JSONInput) VisibleWhen(cond Condition) *JSONInput {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *JSONInput) Hint(hint string) *JSONInput {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the editor.
func (f *JSONInput) Placeholder(placeholder string) *JSONInput {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *JSONInput) ColumnSpanFull() *JSONInput {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *JSONInput) ColumnSpan(n int) *JSONInput {
	f.setColumnSpan(n)
	return f
}

// Rows sets the visible height of the editor in lines of text (4..=30, default 8). Checked at boot.
func (f *JSONInput) Rows(rows int) *JSONInput {
	f.rows = rows
	f.hasRows = true
	return f
}

// Default sets the initial JSON text on the create form (e.g. "{}").
func (f *JSONInput) Default(value string) *JSONInput {
	f.defaultVal = schema.String(value)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *JSONInput) KeepOnCreateAnother() *JSONInput {
	f.setKeepOnCreateAnother()
	return f
}

// parseJSONInput validates one submitted JSONInput JSON value and returns the normalized jsontext.Value
// (either JSON null for null/blank strings, or a JSON string holding compacted JSON without user whitespace).
func parseJSONInput(locale Locale, submitted jsontext.Value) (jsontext.Value, string) {
	if len(submitted) == 0 || submitted.Kind() == 'n' {
		return jsontext.Value("null"), ""
	}
	if submitted.Kind() != '"' {
		return nil, jsonInvalid(locale, 1, 1)
	}
	var raw string
	if err := json.Unmarshal(submitted, &raw); err != nil {
		return nil, jsonInvalid(locale, 1, 1)
	}
	if len(raw) > MaxJSONBytes {
		return nil, textJSONTooLarge.in(locale)
	}
	if strings.TrimSpace(raw) == "" {
		return jsontext.Value("null"), ""
	}
	compact, msg := validateJSONText(locale, raw)
	if msg != "" {
		return nil, msg
	}
	encoded, err := json.Marshal(compact)
	if err != nil {
		return nil, jsonInvalid(locale, 1, 1)
	}
	return jsontext.Value(encoded), ""
}

// validateJSONText checks that raw holds exactly one valid JSON value and returns its compact form.
func validateJSONText(locale Locale, raw string) (string, string) {
	dec := jsontext.NewDecoder(strings.NewReader(raw))
	val, err := dec.ReadValue()
	if err != nil {
		offset := dec.InputOffset()
		if syn, ok := errors.AsType[*jsontext.SyntacticError](err); ok {
			offset = syn.ByteOffset
		}
		line, col := lineColFromOffset(raw, offset)
		return "", jsonInvalid(locale, line, col)
	}
	cloned := val.Clone()
	if dec.PeekKind() != 0 {
		offset := dec.InputOffset()
		if _, err := dec.ReadToken(); err != nil {
			if syn, ok := errors.AsType[*jsontext.SyntacticError](err); ok {
				offset = syn.ByteOffset
			}
		}
		line, col := lineColFromOffset(raw, offset)
		return "", jsonInvalid(locale, line, col)
	}
	if err := cloned.Compact(); err != nil {
		return "", jsonInvalid(locale, 1, 1)
	}
	return string(cloned), ""
}

func lineColFromOffset(text string, offset int64) (int, int) {
	if offset < 0 {
		offset = 0
	}
	if int(offset) > len(text) {
		offset = int64(len(text))
	}
	line, col := 1, 1
	for _, r := range text[:offset] {
		if r == '\n' {
			line++
			col = 1
		} else {
			col++
		}
	}
	return line, col
}

// formatJSONFieldForRead encodes a JSON model field as a 2-space indented JSON string (or null when nil/empty).
func formatJSONFieldForRead(v reflect.Value) schema.Scalar {
	if !v.IsValid() {
		return schema.Null()
	}
	if v.Kind() == reflect.Pointer {
		if v.IsNil() {
			return schema.Null()
		}
		v = v.Elem()
	}
	t := v.Type()
	switch {
	case t == rawMessageType:
		raw := v.Interface().(stdjson.RawMessage)
		return formatRawJSONScalar(raw)
	case t == jsontextValType:
		raw := v.Interface().(jsontext.Value)
		return formatRawJSONScalar(raw)
	case t.Kind() == reflect.String:
		s := v.String()
		if strings.TrimSpace(s) == "" {
			return schema.Null()
		}
		if pretty, err := formatJSONBytes([]byte(s)); err == nil {
			return schema.String(pretty)
		}
		return schema.String(s)
	case t.Kind() == reflect.Struct && t.PkgPath() == "go.laravel.com/db" && strings.HasPrefix(t.Name(), "JSON["):
		inner := v.FieldByName("V")
		if !inner.IsValid() {
			return schema.Null()
		}
		if inner.Kind() == reflect.Interface && inner.IsNil() {
			return schema.Null()
		}
		if inner.Type() == rawMessageType {
			return formatRawJSONScalar(inner.Interface().(stdjson.RawMessage))
		}
		if inner.Type() == jsontextValType {
			return formatRawJSONScalar(inner.Interface().(jsontext.Value))
		}
		b, err := json.Marshal(inner.Interface(), jsontext.WithIndent("  "), json.Deterministic(true))
		if err != nil {
			return schema.Null()
		}
		if bytes.Equal(bytes.TrimSpace(b), []byte("null")) {
			return schema.Null()
		}
		return schema.String(string(b))
	default:
		return schema.Null()
	}
}

func formatRawJSONScalar(raw []byte) schema.Scalar {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return schema.Null()
	}
	if pretty, err := formatJSONBytes(trimmed); err == nil {
		return schema.String(pretty)
	}
	return schema.String(string(raw))
}

func formatJSONBytes(raw []byte) (string, error) {
	val := jsontext.Value(bytes.Clone(raw))
	if err := val.Indent(jsontext.WithIndent("  ")); err != nil {
		return "", err
	}
	return string(val), nil
}
