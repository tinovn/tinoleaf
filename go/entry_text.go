package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// entryBase holds the options shared by every infolist entry builder.
type entryBase struct {
	def      entryDef
	label    string
	hasLabel bool
	span     schema.EntrySpan
}

func newEntryBase(field any) entryBase {
	return entryBase{
		def: entryDef{ref: refOf(field)},
	}
}

func (b *entryBase) entryDef() *entryDef { return &b.def }

func (b *entryBase) setLabel(label string) {
	b.label = label
	b.hasLabel = true
}

func (b *entryBase) setColumnSpanFull() { b.span = schema.EntrySpanFull }

func (b *entryBase) resolvedLabel(fallback string) string {
	return resolveLabel(b.label, b.hasLabel, fallback)
}

// TextEntry displays a model field as read-only text on a view page: NewTextEntry(&o.Code).Mono().Copyable().
type TextEntry struct {
	entryBase
	mono        bool
	copyable    bool
	placeholder string
}

// NewTextEntry returns a text entry for field, a pointer into the model prototype such as &o.Code.
// It panics when field is nil.
func NewTextEntry[T any](field *T) *TextEntry {
	e := &TextEntry{entryBase: newEntryBase(field)}
	e.def.build = func(n nodeName) schema.Entry {
		return schema.TextEntry{
			Name:        n.Name,
			Label:       e.resolvedLabel(n.Label),
			Mono:        e.mono,
			Copyable:    e.copyable,
			Span:        e.span,
			Placeholder: e.placeholder,
		}
	}
	return e
}

// Label sets the entry label. Default: derived from the column name (customer_id -> "Customer").
func (e *TextEntry) Label(label string) *TextEntry {
	e.setLabel(label)
	return e
}

// ColumnSpanFull stretches the entry across the entire row of a multi-column infolist section.
func (e *TextEntry) ColumnSpanFull() *TextEntry {
	e.setColumnSpanFull()
	return e
}

// Mono renders the value in a monospace font, for codes and phone numbers.
func (e *TextEntry) Mono() *TextEntry {
	e.mono = true
	return e
}

// Copyable adds a copy button beside the value.
func (e *TextEntry) Copyable() *TextEntry {
	e.copyable = true
	return e
}

// Placeholder sets the muted text shown when the value is null or empty.
func (e *TextEntry) Placeholder(text string) *TextEntry {
	e.placeholder = text
	return e
}

// Relationship displays the title field of the related record instead of the foreign key:
// NewTextEntry(&o.CustomerID).Relationship(func(c *Customer) *string { return &c.Name }).
// The related model must have a resource in the panel.
func (e *TextEntry) Relationship[R any, V any](title func(target *R) *V) *TextEntry {
	e.def.relation = belongsTo(title)
	return e
}
