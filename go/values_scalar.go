package tinoleaf

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"reflect"
	"strconv"
	"time"
	"unicode/utf8"

	"go.laravel.com/db"

	"github.com/tinovn/tinoleaf/go/schema"
)

// MaxArrayItems is the hard upper bound on elements in any string-array form field.
const MaxArrayItems = 100

// fieldValue encodes a model field as a schema v1.2 FieldValue (either a Scalar or a JSON string array).
func fieldValue(v reflect.Value) schema.FieldValue {
	if !v.IsValid() {
		return schema.Null().FieldValue()
	}
	if v.Kind() == reflect.Pointer {
		if v.IsNil() {
			return schema.Null().FieldValue()
		}
		v = v.Elem()
	}
	if j, ok := v.Interface().(db.JSON[[]string]); ok {
		return schema.Strings(j.V)
	}
	if v.Kind() == reflect.Slice && v.Type().Elem().Kind() == reflect.String {
		items := make([]string, v.Len())
		for i := range v.Len() {
			items[i] = v.Index(i).String()
		}
		return schema.Strings(items)
	}
	return cell(v).FieldValue()
}

// ParseStringList decodes a raw JSON array of strings, enforcing MaxArrayItems.
func ParseStringList(raw jsontext.Value) ([]string, error) {
	if raw.Kind() != '[' {
		return nil, fmt.Errorf("tinoleaf: expected a JSON array of strings, got %v", raw.Kind())
	}
	var items []string
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, fmt.Errorf("tinoleaf: string list must contain only strings: %w", err)
	}
	if len(items) > MaxArrayItems {
		return nil, fmt.Errorf("tinoleaf: string list has %d items, maximum is %d", len(items), MaxArrayItems)
	}
	if items == nil {
		items = []string{}
	}
	return items, nil
}

// ParseStringListJSON parses a JSON-encoded string (such as a SQLite text column) into a string slice.
func ParseStringListJSON(raw string) ([]string, error) {
	return ParseStringList(jsontext.Value(raw))
}

// SerializeStringListJSON encodes a string slice into JSON text ("[]" for nil/empty).
func SerializeStringListJSON(items []string) (string, error) {
	if items == nil {
		items = []string{}
	}
	b, err := json.Marshal(items)
	if err != nil {
		return "", err
	}
	return string(b), nil
}

// ValidateStringList enforces MaxArrayItems and optional minItems, maxItems, and maxTagLength (0 = unset).
func ValidateStringList(items []string, minItems, maxItems, maxTagLength int) error {
	if len(items) > MaxArrayItems {
		return fmt.Errorf("tinoleaf: at most %d items allowed, got %d", MaxArrayItems, len(items))
	}
	if minItems > 0 && len(items) < minItems {
		return fmt.Errorf("tinoleaf: at least %d items required, got %d", minItems, len(items))
	}
	if maxItems > 0 && len(items) > maxItems {
		return fmt.Errorf("tinoleaf: at most %d items allowed, got %d", maxItems, len(items))
	}
	if maxTagLength > 0 {
		for i, item := range items {
			if n := utf8.RuneCountInString(item); n > maxTagLength {
				return fmt.Errorf("tinoleaf: item %d is %d characters, maximum is %d", i, n, maxTagLength)
			}
		}
	}
	return nil
}

// cell is the JSON value of a model field in a row or a record: strings, numbers and booleans as they are,
// instants as RFC 3339, dates and other text-like values as text, a nil pointer as null.
func cell(v reflect.Value) schema.Scalar {
	if v.Kind() == reflect.Pointer {
		if v.IsNil() {
			return schema.Null()
		}
		v = v.Elem()
	}
	if t, ok := v.Interface().(time.Time); ok {
		return schema.String(t.Format(time.RFC3339Nano))
	}
	switch v.Kind() {
	case reflect.String:
		return schema.String(v.String())
	case reflect.Bool:
		return schema.Bool(v.Bool())
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return schema.Int(v.Int())
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return schema.Int(int64(v.Uint()))
	case reflect.Float32, reflect.Float64:
		return schema.Float(v.Float())
	}
	if s, ok := v.Interface().(fmt.Stringer); ok {
		return schema.String(s.String())
	}
	return schema.Null()
}

// keyText is a record key as the contract writes it: always a string.
func keyText(v reflect.Value) string {
	switch v.Kind() {
	case reflect.String:
		return v.String()
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return strconv.FormatInt(v.Int(), 10)
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return strconv.FormatUint(v.Uint(), 10)
	}
	return fmt.Sprint(v.Interface())
}

// parseValue reads a filter value from the query string as the Go type of the field it filters, the way
// the Rust version reads it with serde ("3" for an integer column, "true" for a boolean one). A value
// that does not read is refused by the caller.
func parseValue(t reflect.Type, raw string) (any, bool) {
	if t.Kind() == reflect.Pointer {
		t = t.Elem()
	}
	switch t.Kind() {
	case reflect.String:
		return reflect.ValueOf(raw).Convert(t).Interface(), true
	case reflect.Bool:
		b, err := strconv.ParseBool(raw)
		if err != nil || (raw != "true" && raw != "false") {
			return nil, false
		}
		return reflect.ValueOf(b).Convert(t).Interface(), true
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64,
		reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		return parseKey(t, raw)
	case reflect.Float32, reflect.Float64:
		f, err := strconv.ParseFloat(raw, t.Bits())
		if err != nil {
			return nil, false
		}
		return reflect.ValueOf(f).Convert(t).Interface(), true
	}
	return nil, false
}
