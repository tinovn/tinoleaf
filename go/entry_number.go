package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// NumberEntry displays a read-only numeric model field: NewNumberEntry(&o.ItemsCount).Suffix("món").
type NumberEntry struct {
	entryBase
	decimals *int
	suffix   string
}

// NewNumberEntry returns a number entry for an integer or floating-point model field pointer.
// It panics when field is nil.
func NewNumberEntry[T NumberValue](field *T) *NumberEntry {
	e := &NumberEntry{entryBase: newEntryBase(field)}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.NumberEntry{
			Name:     n.Name,
			Label:    e.resolvedLabel(n.Label),
			Decimals: cloneIntPtr(e.decimals),
			Suffix:   e.suffix,
			Span:     e.span,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *NumberEntry) Label(label string) *NumberEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *NumberEntry) ColumnSpanFull() *NumberEntry {
	e.setColumnSpanFull()
	return e
}

// Decimals sets the number of digits shown after the decimal separator.
func (e *NumberEntry) Decimals(decimals uint8) *NumberEntry {
	d := int(decimals)
	e.decimals = &d
	return e
}

// Suffix sets the unit shown after the number, such as "món" or "kg".
func (e *NumberEntry) Suffix(suffix string) *NumberEntry {
	e.suffix = suffix
	return e
}
