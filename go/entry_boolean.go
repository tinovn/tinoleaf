package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// BooleanEntry renders a read-only boolean indicator with optional custom labels:
// NewBooleanEntry(&p.IsVisible).TrueLabel("Đang hiện").FalseLabel("Đang ẩn").
type BooleanEntry struct {
	entryBase
	trueLabel  string
	falseLabel string
}

// NewBooleanEntry returns a boolean entry for a bool or *bool model field pointer.
// It panics when field is nil.
func NewBooleanEntry[T BoolValue](field *T) *BooleanEntry {
	e := &BooleanEntry{entryBase: newEntryBase(field)}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.BooleanEntry{
			Name:       n.Name,
			Label:      e.resolvedLabel(n.Label),
			TrueLabel:  e.trueLabel,
			FalseLabel: e.falseLabel,
			Span:       e.span,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *BooleanEntry) Label(label string) *BooleanEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *BooleanEntry) ColumnSpanFull() *BooleanEntry {
	e.setColumnSpanFull()
	return e
}

// TrueLabel sets the text shown when the value is true. Default: renderer localized "Có" / "Yes".
func (e *BooleanEntry) TrueLabel(label string) *BooleanEntry {
	e.trueLabel = label
	return e
}

// FalseLabel sets the text shown when the value is false. Default: renderer localized "Không" / "No".
func (e *BooleanEntry) FalseLabel(label string) *BooleanEntry {
	e.falseLabel = label
	return e
}
