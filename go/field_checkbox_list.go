package tinoleaf

import (
	"fmt"

	"github.com/tinovn/tinoleaf/go/schema"
)

// CheckboxList is a form field choosing multiple values from a checklist with optional descriptions.
type CheckboxList struct {
	fieldBase
	defaultVal     schema.FieldValue
	options        []schema.ChoiceWithDescription
	columns        int
	hasColumns     bool
	bulkToggleable bool
	minItems       int
	hasMinItems    bool
	maxItems       int
	hasMaxItems    bool
}

// NewCheckboxList returns a checkbox-list field bound to a JSON string-list model field pointer.
// It panics when field is nil.
func NewCheckboxList[T StringListValue](field *T) *CheckboxList {
	return buildCheckboxList(newFieldBase(field))
}

// NewInputCheckboxList returns an untyped checkbox-list field for a custom action dialog or repeater sub-field.
func NewInputCheckboxList(name, label string) *CheckboxList {
	return buildCheckboxList(newInputFieldBase(name, label))
}

func buildCheckboxList(base fieldBase) *CheckboxList {
	f := &CheckboxList{fieldBase: base}
	f.def.validate = func(name string) error {
		if len(f.options) == 0 {
			return fmt.Errorf("checkbox_list `%s` needs at least one option", name)
		}
		if f.hasColumns && (f.columns < 1 || f.columns > 3) {
			return fmt.Errorf("checkbox_list `%s` Columns(%d) must be 1, 2 or 3", name, f.columns)
		}
		return checkItemBounds(name, f.minItems, f.hasMinItems, f.maxItems, f.hasMaxItems)
	}
	f.def.build = func(n nodeName) schema.Field {
		options := make([]schema.ChoiceWithDescription, len(f.options))
		copy(options, f.options)
		return schema.CheckboxListField{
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
			Options:             options,
			Columns:             f.columns,
			BulkToggleable:      f.bulkToggleable,
			MinItems:            f.minItems,
			MaxItems:            f.maxItems,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *CheckboxList) Label(label string) *CheckboxList {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *CheckboxList) Required() *CheckboxList {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *CheckboxList) Disabled() *CheckboxList {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *CheckboxList) DisabledWhen(cond Condition) *CheckboxList {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *CheckboxList) VisibleWhen(cond Condition) *CheckboxList {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *CheckboxList) Hint(hint string) *CheckboxList {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text.
func (f *CheckboxList) Placeholder(placeholder string) *CheckboxList {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *CheckboxList) ColumnSpanFull() *CheckboxList {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *CheckboxList) ColumnSpan(n int) *CheckboxList {
	f.setColumnSpan(n)
	return f
}

// Option adds a choice without a description in declaration order.
func (f *CheckboxList) Option(value, label string) *CheckboxList {
	f.options = append(f.options, schema.ChoiceWithDescription{Value: value, Label: label})
	f.def.choices = append(f.def.choices, value)
	return f
}

// OptionWithDescription adds a choice with a helper description in declaration order.
func (f *CheckboxList) OptionWithDescription(value, label, description string) *CheckboxList {
	f.options = append(f.options, schema.ChoiceWithDescription{Value: value, Label: label, Description: description})
	f.def.choices = append(f.def.choices, value)
	return f
}

// Options replaces the choices without descriptions.
func (f *CheckboxList) Options(choices ...schema.Choice) *CheckboxList {
	f.options = make([]schema.ChoiceWithDescription, len(choices))
	f.def.choices = make([]string, len(choices))
	for i, c := range choices {
		f.options[i] = schema.ChoiceWithDescription{Value: c.Value, Label: c.Label}
		f.def.choices[i] = c.Value
	}
	return f
}

// OptionsWithDescription replaces the choices with optional helper descriptions.
func (f *CheckboxList) OptionsWithDescription(choices ...schema.ChoiceWithDescription) *CheckboxList {
	f.options = make([]schema.ChoiceWithDescription, len(choices))
	copy(f.options, choices)
	f.def.choices = make([]string, len(choices))
	for i, c := range choices {
		f.def.choices[i] = c.Value
	}
	return f
}

// Columns lays out the checklist in 1, 2, or 3 columns. Default 1.
func (f *CheckboxList) Columns(n int) *CheckboxList {
	f.columns = n
	f.hasColumns = true
	return f
}

// BulkToggleable shows a "Select all / Deselect all" toggle above the checklist.
func (f *CheckboxList) BulkToggleable() *CheckboxList {
	f.bulkToggleable = true
	return f
}

// MinItems sets the minimum number of checked items (1..=100).
func (f *CheckboxList) MinItems(n int) *CheckboxList {
	f.minItems = n
	f.hasMinItems = true
	return f
}

// MaxItems sets the maximum number of checked items (1..=100).
func (f *CheckboxList) MaxItems(n int) *CheckboxList {
	f.maxItems = n
	f.hasMaxItems = true
	return f
}

// Default sets the initially checked values on the create form.
func (f *CheckboxList) Default(values ...string) *CheckboxList {
	f.defaultVal = schema.Strings(values)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *CheckboxList) KeepOnCreateAnother() *CheckboxList {
	f.setKeepOnCreateAnother()
	return f
}
