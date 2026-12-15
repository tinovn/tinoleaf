package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// fieldBase holds the options shared by every form field builder.
type fieldBase struct {
	def         fieldDef
	label       string
	hasLabel    bool
	disabled    bool
	hint        string
	placeholder string
	span        schema.FieldSpan
	defaultVal  schema.Scalar
}

func newFieldBase(field any) fieldBase {
	return fieldBase{
		def: fieldDef{ref: refOf(field)},
	}
}

func newInputFieldBase(name, label string) fieldBase {
	b := fieldBase{
		def: fieldDef{name: name},
	}
	if label != "" {
		b.setLabel(label)
	}
	return b
}

func (b *fieldBase) fieldDef() *fieldDef { return &b.def }

func (b *fieldBase) setLabel(label string) {
	b.label = label
	b.hasLabel = true
}

func (b *fieldBase) setRequired() { b.def.required = true }

func (b *fieldBase) setDisabled() { b.disabled = true }

func (b *fieldBase) setHint(hint string) { b.hint = hint }

func (b *fieldBase) setPlaceholder(placeholder string) { b.placeholder = placeholder }

func (b *fieldBase) setColumnSpanFull() { b.span = schema.FieldSpanFull }

func (b *fieldBase) resolvedLabel(fallback string) string {
	return resolveLabel(b.label, b.hasLabel, fallback)
}
