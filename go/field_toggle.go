package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// Toggle is a boolean switch form field: NewToggle(&p.Visible).Default(true).
type Toggle struct {
	fieldBase
}

// NewToggle returns a toggle switch field for a bool or *bool model field pointer.
// It panics when field is nil.
func NewToggle[T BoolValue](field *T) *Toggle {
	return buildToggle(newFieldBase(field))
}

// NewInputToggle returns an untyped toggle switch field for a custom action dialog.
func NewInputToggle(name, label string) *Toggle {
	return buildToggle(newInputFieldBase(name, label))
}

func buildToggle(base fieldBase) *Toggle {
	f := &Toggle{fieldBase: base}
	f.def.build = func(n nodeName) schema.Field {
		return schema.ToggleField{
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
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *Toggle) Label(label string) *Toggle {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *Toggle) Required() *Toggle {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *Toggle) Disabled() *Toggle {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *Toggle) DisabledWhen(cond Condition) *Toggle {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *Toggle) VisibleWhen(cond Condition) *Toggle {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *Toggle) Hint(hint string) *Toggle {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text for the field.
func (f *Toggle) Placeholder(placeholder string) *Toggle {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *Toggle) ColumnSpanFull() *Toggle {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *Toggle) ColumnSpan(n int) *Toggle {
	f.setColumnSpan(n)
	return f
}

// Default sets the initial switch value on the create form.
func (f *Toggle) Default(value bool) *Toggle {
	f.defaultVal = schema.Bool(value)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *Toggle) KeepOnCreateAnother() *Toggle {
	f.setKeepOnCreateAnother()
	return f
}
