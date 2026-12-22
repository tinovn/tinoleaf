package tinoleaf

import (
	"fmt"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Radio is a single-choice form field rendered as a vertical radio group, RadioCards (.Cards()), or ChoiceButtons (.Buttons()).
type Radio struct {
	fieldBase
	options []schema.ChoiceWithDescription
	cards   bool
	buttons bool
}

// NewRadio returns a radio field for the model field pointer storing the chosen value (like NewSelect).
// It panics when field is nil.
func NewRadio[T any](field *T) *Radio {
	return buildRadio(newFieldBase(field))
}

// NewInputRadio returns an untyped radio field for a custom action dialog or repeater sub-field.
func NewInputRadio(name, label string) *Radio {
	return buildRadio(newInputFieldBase(name, label))
}

func buildRadio(base fieldBase) *Radio {
	f := &Radio{fieldBase: base}
	f.def.validate = func(name string) error {
		if f.cards && f.buttons {
			return fmt.Errorf("Radio `%s` cannot enable both cards() and buttons()", name)
		}
		if f.buttons && (len(f.options) == 0 || len(f.options) > 6) {
			return fmt.Errorf("Radio `%s` with buttons() supports 1 to 6 options (got %d); use Select or standard Radio for larger lists", name, len(f.options))
		}
		if len(f.options) == 0 {
			return fmt.Errorf("radio `%s` needs at least one option", name)
		}
		return nil
	}
	f.def.build = func(n nodeName) schema.Field {
		options := make([]schema.ChoiceWithDescription, len(f.options))
		copy(options, f.options)
		return schema.RadioField{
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
			Cards:               f.cards,
			Buttons:             f.buttons,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *Radio) Label(label string) *Radio {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *Radio) Required() *Radio {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *Radio) Disabled() *Radio {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *Radio) DisabledWhen(cond Condition) *Radio {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *Radio) VisibleWhen(cond Condition) *Radio {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *Radio) Hint(hint string) *Radio {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text.
func (f *Radio) Placeholder(placeholder string) *Radio {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *Radio) ColumnSpanFull() *Radio {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *Radio) ColumnSpan(n int) *Radio {
	f.setColumnSpan(n)
	return f
}

// Option adds a choice without a description in declaration order.
func (f *Radio) Option(value, label string) *Radio {
	f.options = append(f.options, schema.ChoiceWithDescription{Value: value, Label: label})
	f.def.choices = append(f.def.choices, value)
	return f
}

// OptionWithDescription adds a choice with a helper description in declaration order.
func (f *Radio) OptionWithDescription(value, label, description string) *Radio {
	f.options = append(f.options, schema.ChoiceWithDescription{Value: value, Label: label, Description: description})
	f.def.choices = append(f.def.choices, value)
	return f
}

// Options replaces the choices without descriptions.
func (f *Radio) Options(choices ...schema.Choice) *Radio {
	f.options = make([]schema.ChoiceWithDescription, len(choices))
	f.def.choices = make([]string, len(choices))
	for i, c := range choices {
		f.options[i] = schema.ChoiceWithDescription{Value: c.Value, Label: c.Label}
		f.def.choices[i] = c.Value
	}
	return f
}

// OptionsWithDescription replaces the choices with optional helper descriptions.
func (f *Radio) OptionsWithDescription(choices ...schema.ChoiceWithDescription) *Radio {
	f.options = make([]schema.ChoiceWithDescription, len(choices))
	copy(f.options, choices)
	f.def.choices = make([]string, len(choices))
	for i, c := range choices {
		f.def.choices[i] = c.Value
	}
	return f
}

// Cards draws the choices as Tino DS RadioCards.
func (f *Radio) Cards() *Radio {
	f.cards = true
	return f
}

// Buttons draws the choices as compact ChoiceButtons (tino-ui 2.23.0) with optional icon and semantic color.
// Mutually exclusive with Cards(); requires 1..=6 options (checked at boot).
func (f *Radio) Buttons() *Radio {
	f.buttons = true
	return f
}

// OptionButton appends one choice with icon and semantic color in declaration order.
func (f *Radio) OptionButton(value, label string, icon schema.Icon, color schema.Color) *Radio {
	f.options = append(f.options, schema.ChoiceWithDescription{
		Value: value,
		Label: label,
		Icon:  icon,
		Color: color,
	})
	f.def.choices = append(f.def.choices, value)
	return f
}

// Default sets the initially chosen value on the create form.
func (f *Radio) Default(value string) *Radio {
	f.defaultVal = schema.String(value)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *Radio) KeepOnCreateAnother() *Radio {
	f.setKeepOnCreateAnother()
	return f
}
