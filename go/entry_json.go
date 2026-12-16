package tinoleaf

import (
	"fmt"

	"github.com/tinovn/tinoleaf/go/schema"
)

// JSONEntry displays a read-only formatted JSON string in a monospace block on a record view page:
// NewJSONEntry(&p.Specs).Label("Thuộc tính kỹ thuật").ColumnSpanFull().
type JSONEntry struct {
	entryBase
	placeholder string
}

// NewJSONEntry returns a JSON infolist entry bound to a JSON or string model field pointer.
// Supported column types match NewJSONInput (checked at boot). It panics when field is nil.
func NewJSONEntry[T any](field *T) *JSONEntry {
	e := &JSONEntry{entryBase: newEntryBase(field)}
	e.def.jsonEntry = true
	e.def.validateCol = func(name string, col column) error {
		if !isJSONColumnType(col.Type) {
			return fmt.Errorf("json entry `%s` uses unsupported column type `%s`; use string, *string, json.RawMessage, *json.RawMessage, jsontext.Value, or db.JSON[T]", name, col.Type)
		}
		return nil
	}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.JSONEntry{
			Name:        n.Name,
			Label:       e.resolvedLabel(n.Label),
			Span:        e.span,
			Placeholder: e.placeholder,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *JSONEntry) Label(label string) *JSONEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *JSONEntry) ColumnSpanFull() *JSONEntry {
	e.setColumnSpanFull()
	return e
}

// Placeholder sets the muted text shown when the value is null or empty.
func (e *JSONEntry) Placeholder(text string) *JSONEntry {
	e.placeholder = text
	return e
}
