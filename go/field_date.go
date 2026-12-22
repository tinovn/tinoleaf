package tinoleaf

import "github.com/tinovn/tinoleaf/go/schema"

// DatePicker is a calendar date form field exchanging YYYY-MM-DD values: NewDatePicker(&o.DueOn).
type DatePicker struct {
	fieldBase
	lunar bool
}

// NewDatePicker returns a calendar date field for a date.Date or *date.Date model field pointer.
// It panics when field is nil.
func NewDatePicker[T DateValue](field *T) *DatePicker {
	return buildDatePicker(newFieldBase(field))
}

// NewInputDatePicker returns an untyped calendar date field for a custom action dialog.
func NewInputDatePicker(name, label string) *DatePicker {
	return buildDatePicker(newInputFieldBase(name, label))
}

func buildDatePicker(base fieldBase) *DatePicker {
	f := &DatePicker{fieldBase: base}
	f.def.build = func(n nodeName) schema.Field {
		return schema.DateField{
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
			Lunar:               f.lunar,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *DatePicker) Label(label string) *DatePicker {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *DatePicker) Required() *DatePicker {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *DatePicker) Disabled() *DatePicker {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *DatePicker) DisabledWhen(cond Condition) *DatePicker {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *DatePicker) VisibleWhen(cond Condition) *DatePicker {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *DatePicker) Hint(hint string) *DatePicker {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the date picker.
func (f *DatePicker) Placeholder(placeholder string) *DatePicker {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *DatePicker) ColumnSpanFull() *DatePicker {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *DatePicker) ColumnSpan(n int) *DatePicker {
	f.setColumnSpan(n)
	return f
}

// Lunar annotates calendar day cells with Vietnamese lunar dates (UTC+7) and displays the full lunar
// caption below the input when a date is selected.
func (f *DatePicker) Lunar() *DatePicker {
	f.lunar = true
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *DatePicker) KeepOnCreateAnother() *DatePicker {
	f.setKeepOnCreateAnother()
	return f
}

// DateTimePicker is a date and time form field in the panel time zone, exchanging RFC 3339 timestamps:
// NewDateTimePicker(&p.PublishedAt).
type DateTimePicker struct {
	fieldBase
	lunar bool
}

// NewDateTimePicker returns a timestamp field for a time.Time or *time.Time model field pointer.
// It panics when field is nil.
func NewDateTimePicker[T DateTimeValue](field *T) *DateTimePicker {
	return buildDateTimePicker(newFieldBase(field))
}

// NewInputDateTimePicker returns an untyped date and time field for a custom action dialog.
func NewInputDateTimePicker(name, label string) *DateTimePicker {
	return buildDateTimePicker(newInputFieldBase(name, label))
}

func buildDateTimePicker(base fieldBase) *DateTimePicker {
	f := &DateTimePicker{fieldBase: base}
	f.def.build = func(n nodeName) schema.Field {
		return schema.DatetimeField{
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
			Lunar:               f.lunar,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *DateTimePicker) Label(label string) *DateTimePicker {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *DateTimePicker) Required() *DateTimePicker {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *DateTimePicker) Disabled() *DateTimePicker {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *DateTimePicker) DisabledWhen(cond Condition) *DateTimePicker {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *DateTimePicker) VisibleWhen(cond Condition) *DateTimePicker {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *DateTimePicker) Hint(hint string) *DateTimePicker {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text inside the datetime picker.
func (f *DateTimePicker) Placeholder(placeholder string) *DateTimePicker {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *DateTimePicker) ColumnSpanFull() *DateTimePicker {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *DateTimePicker) ColumnSpan(n int) *DateTimePicker {
	f.setColumnSpan(n)
	return f
}

// Lunar annotates calendar day cells with Vietnamese lunar dates (UTC+7) and displays the full lunar
// caption below the input when a timestamp is selected.
func (f *DateTimePicker) Lunar() *DateTimePicker {
	f.lunar = true
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *DateTimePicker) KeepOnCreateAnother() *DateTimePicker {
	f.setKeepOnCreateAnother()
	return f
}
