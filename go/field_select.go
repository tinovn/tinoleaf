package tinoleaf

import (
	"context"
	"fmt"
	"slices"

	"github.com/tinovn/tinoleaf/go/schema"
)

// Select is a form field choosing one value from static options or a related resource:
// NewSelect(&p.CategoryID).Relationship(func(c *Category) *string { return &c.Name }).
type Select struct {
	fieldBase
	options    []schema.Choice
	searchable bool
}

// NewSelect returns a select field for the model field pointer storing the chosen value.
// It panics when field is nil.
func NewSelect[T any](field *T) *Select {
	return buildSelect(newFieldBase(field))
}

// NewInputSelect returns an untyped select field for a custom action dialog.
func NewInputSelect(name, label string) *Select {
	return buildSelect(newInputFieldBase(name, label))
}

func buildSelect(base fieldBase) *Select {
	f := &Select{fieldBase: base}
	f.def.validate = func(name string) error {
		if f.def.optionsUsing != nil {
			if f.def.relation.valid() {
				return fmt.Errorf("select `%s` cannot combine OptionsUsing(..) with Relationship(..); remove one of them", name)
			}
			if len(f.options) > 0 {
				return fmt.Errorf("select `%s` cannot combine OptionsUsing(..) with static Option(..); remove one of them", name)
			}
		} else if len(f.def.dependsOn) > 0 {
			return fmt.Errorf("select `%s` sets DependsOn(..) without OptionsUsing(..); add .OptionsUsing(..) or remove .DependsOn(..)", name)
		}
		return nil
	}
	f.def.build = func(n nodeName) schema.Field {
		var options []schema.Choice
		if f.def.optionsUsing == nil && len(f.options) > 0 {
			options = make([]schema.Choice, len(f.options))
			copy(options, f.options)
		}
		var dependsOn []string
		if len(f.def.dependsOn) > 0 {
			dependsOn = slices.Clone(f.def.dependsOn)
		}
		return schema.SelectField{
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
			Searchable:          f.searchable,
			OptionsFromServer:   f.def.optionsUsing != nil,
			DependsOn:           dependsOn,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *Select) Label(label string) *Select {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *Select) Required() *Select {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *Select) Disabled() *Select {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *Select) DisabledWhen(cond Condition) *Select {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *Select) VisibleWhen(cond Condition) *Select {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *Select) Hint(hint string) *Select {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text shown before a value is selected.
func (f *Select) Placeholder(placeholder string) *Select {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *Select) ColumnSpanFull() *Select {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *Select) ColumnSpan(n int) *Select {
	f.setColumnSpan(n)
	return f
}

// Option adds a static choice in declaration order and clears any earlier Relationship.
func (f *Select) Option(value, label string) *Select {
	f.def.relation = relation{}
	f.options = append(f.options, schema.Choice{Value: value, Label: label})
	f.def.choices = append(f.def.choices, value)
	return f
}

// Relationship loads choices from the related model's resource, shown by its title field.
// It clears any earlier static Option calls; the related model must have a resource in the panel.
func (f *Select) Relationship[R any, V any](title func(target *R) *V) *Select {
	f.def.relation = belongsTo(title)
	f.options = nil
	f.def.choices = nil
	return f
}

// Searchable adds a search box to the dropdown of choices.
func (f *Select) Searchable() *Select {
	f.searchable = true
	return f
}

// Default sets the initially selected value on the create form.
func (f *Select) Default(value string) *Select {
	f.defaultVal = schema.String(value)
	return f
}

// OptionsUsing computes choices on the server via POST {path}/_options/{resource}/{field_path}
// and re-validates submitted values on save. Cannot be combined with Relationship or static Option,
// and cannot be used inside a RelationManager form.
func (f *Select) OptionsUsing[U any](fn func(ctx context.Context, oc *OptionsContext[U]) ([]schema.Choice, error)) *Select {
	f.def.optionsUsing = makeOptionsUsing(fn)
	return f
}

// DependsOn names sibling fields in the same scope whose value changes cause the renderer to
// re-fetch server-computed choices via POST _options. Requires OptionsUsing.
func (f *Select) DependsOn(fields ...string) *Select {
	f.def.dependsOn = append(f.def.dependsOn, fields...)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *Select) KeepOnCreateAnother() *Select {
	f.setKeepOnCreateAnother()
	return f
}
