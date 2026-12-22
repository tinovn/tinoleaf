package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// Textarea is a multi-line text form field: NewTextarea(&p.Description).Rows(5).
type Textarea struct {
	fieldBase
	maxLength        uint32
	rows             uint8
	noCharacterCount bool
}

// NewTextarea returns a multi-line text field for a string or *string model field pointer.
// It panics when field is nil.
func NewTextarea[T TextValue](field *T) *Textarea {
	return buildTextarea(newFieldBase(field))
}

// NewInputTextarea returns an untyped multi-line text field for a custom action dialog.
func NewInputTextarea(name, label string) *Textarea {
	return buildTextarea(newInputFieldBase(name, label))
}

func buildTextarea(base fieldBase) *Textarea {
	f := &Textarea{fieldBase: base}
	f.def.build = func(n nodeName) schema.Field {
		return schema.TextareaField{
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
			MaxLength:           int(f.maxLength),
			Rows:                int(f.rows),
			NoCharacterCount:    f.noCharacterCount,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *Textarea) Label(label string) *Textarea {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *Textarea) Required() *Textarea {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *Textarea) Disabled() *Textarea {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *Textarea) DisabledWhen(cond Condition) *Textarea {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *Textarea) VisibleWhen(cond Condition) *Textarea {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *Textarea) Hint(hint string) *Textarea {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the textarea.
func (f *Textarea) Placeholder(placeholder string) *Textarea {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *Textarea) ColumnSpanFull() *Textarea {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *Textarea) ColumnSpan(n int) *Textarea {
	f.setColumnSpan(n)
	return f
}

// MaxLength sets the maximum number of characters accepted by the field; keep it aligned with server rules.
func (f *Textarea) MaxLength(maxLength uint32) *Textarea {
	f.maxLength = maxLength
	return f
}

// Rows sets the visible height of the textarea in lines of text.
func (f *Textarea) Rows(rows uint8) *Textarea {
	f.rows = rows
	return f
}

// Default sets the initial value on the create form.
func (f *Textarea) Default(value string) *Textarea {
	f.defaultVal = schema.String(value)
	return f
}

// CharacterCount shows or hides the {count} / {max_length} counter when MaxLength is set. Default: true.
func (f *Textarea) CharacterCount(enabled bool) *Textarea {
	f.noCharacterCount = !enabled
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *Textarea) KeepOnCreateAnother() *Textarea {
	f.setKeepOnCreateAnother()
	return f
}
