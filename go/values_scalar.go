package tinoleaf

import (
	"fmt"
	"reflect"
	"strconv"
	"time"

	"github.com/tinovn/tinoleaf/go/schema"
)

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
