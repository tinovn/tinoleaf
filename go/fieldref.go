package tinoleaf

import (
	"fmt"
	"reflect"

	"go.laravel.com/db"
	"go.laravel.com/model"
)

// fieldRef is what a builder keeps of a field pointer such as &p.Name: the pointer, resolved to a column of
// the model when the panel registers. A pointer into anything but the prototype the panel passed in fails
// there, so a column of another model or a misspelled field never reaches a request.
type fieldRef struct {
	ptr reflect.Value
}

// refOf wraps a field pointer. It panics on a nil or non-pointer value: that is a mistake in the panel
// declaration, caught when the application starts.
func refOf(field any) fieldRef {
	v := reflect.ValueOf(field)
	if v.Kind() != reflect.Pointer || v.IsNil() {
		panic(fmt.Sprintf("tinoleaf: a column or field takes a pointer to a model field, such as &p.Name, not %T", field))
	}
	return fieldRef{ptr: v}
}

func (f fieldRef) valid() bool { return f.ptr.IsValid() }

// column is a model field resolved through the framework's own column naming (db.Fields).
type column struct {
	Name  string       // database column, e.g. category_id
	Index []int        // field path in the model struct
	Type  reflect.Type // Go type of the field
	Field string       // Go field name, for messages
}

// resolve finds the field of proto (a pointer to a model value) that f points to.
func (f fieldRef) resolve(proto reflect.Value) (column, error) {
	if !f.valid() {
		return column{}, fmt.Errorf("no field given")
	}
	v := proto.Elem()
	for _, field := range db.Fields(v.Type()) {
		fv := v.FieldByIndex(field.Index)
		if fv.CanAddr() && fv.Addr().Pointer() == f.ptr.Pointer() && fv.Addr().Type() == f.ptr.Type() {
			return column{Name: field.Column, Index: field.Index, Type: fv.Type(), Field: v.Type().FieldByIndex(field.Index).Name}, nil
		}
	}
	return column{}, fmt.Errorf("the pointer (%s) is not a column field of %s: pass &m.Field of the model value the callback receives", f.ptr.Type(), v.Type())
}

// modelInfo is what Tinoleaf needs to know about a model type to query it.
type modelInfo struct {
	Type  reflect.Type
	Table string
	Key   column
}

func modelInfoOf(t reflect.Type) (modelInfo, error) {
	keyField, err := model.KeyField(t)
	if err != nil {
		return modelInfo{}, err
	}
	info := modelInfo{Type: t, Table: db.TableName(t.Name())}
	if named, ok := reflect.New(t).Interface().(interface{ TableName() string }); ok {
		info.Table = named.TableName()
	}
	for _, field := range db.Fields(t) {
		if equalIndex(field.Index, keyField.Index) {
			info.Key = column{Name: field.Column, Index: field.Index, Type: keyField.Type, Field: keyField.Name}
		}
	}
	if info.Key.Name == "" {
		return modelInfo{}, fmt.Errorf("model %s: its ID field is not a column", t)
	}
	switch info.Key.Type.Kind() {
	case reflect.Int, reflect.Int32, reflect.Int64, reflect.Uint, reflect.Uint32, reflect.Uint64, reflect.String:
	default:
		return modelInfo{}, fmt.Errorf("model %s: Tinoleaf reads record keys of integer or string type, not %s", t, info.Key.Type)
	}
	return info, nil
}

func equalIndex(a, b []int) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if a[i] != b[i] {
			return false
		}
	}
	return true
}
