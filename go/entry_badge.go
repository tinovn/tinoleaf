package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// BadgeEntry renders read-only enum values as colored badges:
// NewBadgeEntry(&o.Status).Option("paid", "Đã thanh toán", schema.ColorSuccess).
type BadgeEntry struct {
	entryBase
	options []schema.BadgeOption
	plain   bool
}

// NewBadgeEntry returns a badge entry for a model field pointer of any type; its values are matched as
// text against the declared options. It panics when field is nil.
func NewBadgeEntry[T any](field *T) *BadgeEntry {
	e := &BadgeEntry{entryBase: newEntryBase(field)}
	e.def.build = func(n nodeName) schema.Entry {
		options := make([]schema.BadgeOption, len(e.options))
		copy(options, e.options)
		return schema.BadgeEntry{
			Name:    n.Name,
			Label:   e.resolvedLabel(n.Label),
			Options: options,
			Span:    e.span,
			Plain:   e.plain,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name.
func (e *BadgeEntry) Label(label string) *BadgeEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *BadgeEntry) ColumnSpanFull() *BadgeEntry {
	e.setColumnSpanFull()
	return e
}

// Option adds a badge mapping showing value with text label in semantic color.
func (e *BadgeEntry) Option(value, label string, color schema.Color) *BadgeEntry {
	e.options = append(e.options, schema.BadgeOption{
		Value: value,
		Label: label,
		Color: color,
	})
	return e
}

// Plain shows the label as plain text, without the badge and its color (schema/v1 1.22): for kinds, groups
// and cycles, which are not a status. The colors of the options are not used.
func (e *BadgeEntry) Plain() *BadgeEntry {
	e.plain = true
	return e
}
