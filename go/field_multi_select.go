package tinoleaf

import (
	"context"
	"fmt"
	"slices"

	"github.com/tinovn/tinoleaf/go/schema"
)

// MultiSelect is a form field choosing multiple values from static options or a related resource.
type MultiSelect struct {
	fieldBase
	defaultVal  schema.FieldValue
	options     []schema.Choice
	searchable  bool
	minItems    int
	hasMinItems bool
	maxItems    int
	hasMaxItems bool
}

// NewMultiSelect returns a multi-select field bound to a JSON string-list model field pointer.
// It panics when field is nil.
func NewMultiSelect[T StringListValue](field *T) *MultiSelect {
	f := &MultiSelect{fieldBase: newFieldBase(field)}
	f.initDef()
	return f
}

// NewInputMultiSelect returns an untyped multi-select field for a custom action dialog or repeater sub-field.
func NewInputMultiSelect(name, label string) *MultiSelect {
	f := &MultiSelect{fieldBase: newInputFieldBase(name, label)}
	f.initDef()
	return f
}

// NewMultiSelectRelation returns a multi-select field backed by a belongs-to-many relationship
// named relationName on the model, sent under JSON key name (such as "tag_ids"), and shown by title.
func NewMultiSelectRelation[R any, V any](name, relationName string, title func(target *R) *V) *MultiSelect {
	if name == "" {
		panic("tinoleaf: NewMultiSelectRelation requires a non-empty field name")
	}
	if relationName == "" {
		panic("tinoleaf: NewMultiSelectRelation requires a non-empty relation name")
	}
	f := &MultiSelect{
		fieldBase: fieldBase{
			def: fieldDef{
				name:       name,
				manyToMany: relationName,
				relation:   belongsTo(title),
			},
		},
	}
	f.initDef()
	return f
}

func (f *MultiSelect) initDef() {
	f.def.validate = func(name string) error {
		if f.def.optionsUsing != nil {
			if f.def.relation.valid() || f.def.manyToMany != "" {
				return fmt.Errorf("multi_select `%s` cannot combine OptionsUsing(..) with Relationship(..) or NewMultiSelectRelation; remove one of them", name)
			}
			if len(f.options) > 0 {
				return fmt.Errorf("multi_select `%s` cannot combine OptionsUsing(..) with static Option(..)/Options(..); remove one of them", name)
			}
		} else {
			if len(f.def.dependsOn) > 0 {
				return fmt.Errorf("multi_select `%s` sets DependsOn(..) without OptionsUsing(..); add .OptionsUsing(..) or remove .DependsOn(..)", name)
			}
			if !f.def.relation.valid() && len(f.options) == 0 {
				return fmt.Errorf("multi_select `%s` needs static Options(..), Relationship(..), or OptionsUsing(..)", name)
			}
		}
		return checkItemBounds(name, f.minItems, f.hasMinItems, f.maxItems, f.hasMaxItems)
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
		return schema.MultiSelectField{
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
			MinItems:            f.minItems,
			MaxItems:            f.maxItems,
			OptionsFromServer:   f.def.optionsUsing != nil,
			DependsOn:           dependsOn,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *MultiSelect) Label(label string) *MultiSelect {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *MultiSelect) Required() *MultiSelect {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *MultiSelect) Disabled() *MultiSelect {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *MultiSelect) DisabledWhen(cond Condition) *MultiSelect {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *MultiSelect) VisibleWhen(cond Condition) *MultiSelect {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *MultiSelect) Hint(hint string) *MultiSelect {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text shown when no values are selected.
func (f *MultiSelect) Placeholder(placeholder string) *MultiSelect {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *MultiSelect) ColumnSpanFull() *MultiSelect {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *MultiSelect) ColumnSpan(n int) *MultiSelect {
	f.setColumnSpan(n)
	return f
}

// Option adds a static choice in declaration order and clears any earlier relationship.
func (f *MultiSelect) Option(value, label string) *MultiSelect {
	f.def.relation = relation{}
	f.def.manyToMany = ""
	f.options = append(f.options, schema.Choice{Value: value, Label: label})
	f.def.choices = append(f.def.choices, value)
	return f
}

// Options replaces static choices in declaration order and clears any earlier relationship.
func (f *MultiSelect) Options(choices ...schema.Choice) *MultiSelect {
	f.def.relation = relation{}
	f.def.manyToMany = ""
	f.options = make([]schema.Choice, len(choices))
	copy(f.options, choices)
	f.def.choices = make([]string, len(choices))
	for i, c := range choices {
		f.def.choices[i] = c.Value
	}
	return f
}

// Relationship loads choices from the related model's resource, shown by its title field.
// It clears any earlier static Option calls; the related model must have a resource in the panel.
func (f *MultiSelect) Relationship[R any, V any](title func(target *R) *V) *MultiSelect {
	f.def.relation = belongsTo(title)
	f.def.manyToMany = ""
	f.options = nil
	f.def.choices = nil
	return f
}

// Searchable adds a search box to filter or query choices.
func (f *MultiSelect) Searchable() *MultiSelect {
	f.searchable = true
	return f
}

// MinItems sets the minimum number of selected items (1..=100).
func (f *MultiSelect) MinItems(n int) *MultiSelect {
	f.minItems = n
	f.hasMinItems = true
	return f
}

// MaxItems sets the maximum number of selected items (1..=100).
func (f *MultiSelect) MaxItems(n int) *MultiSelect {
	f.maxItems = n
	f.hasMaxItems = true
	return f
}

// Default sets the initially selected values on the create form.
func (f *MultiSelect) Default(values ...string) *MultiSelect {
	f.defaultVal = schema.Strings(values)
	return f
}

// OptionsUsing computes choices on the server via POST {path}/_options/{resource}/{field_path}
// and re-validates submitted values on save. Cannot be combined with Relationship, NewMultiSelectRelation,
// or static Option/Options, and cannot be used inside a RelationManager form.
func (f *MultiSelect) OptionsUsing[U any](fn func(ctx context.Context, oc *OptionsContext[U]) ([]schema.Choice, error)) *MultiSelect {
	f.def.optionsUsing = makeOptionsUsing(fn)
	return f
}

// DependsOn names sibling fields in the same scope whose value changes cause the renderer to
// re-fetch server-computed choices via POST _options. Requires OptionsUsing.
func (f *MultiSelect) DependsOn(fields ...string) *MultiSelect {
	f.def.dependsOn = append(f.def.dependsOn, fields...)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *MultiSelect) KeepOnCreateAnother() *MultiSelect {
	f.setKeepOnCreateAnother()
	return f
}

func checkItemBounds(name string, minItems int, hasMin bool, maxItems int, hasMax bool) error {
	if hasMin && (minItems < 1 || minItems > MaxArrayItems) {
		return fmt.Errorf("field `%s` MinItems(%d) must be between 1 and %d", name, minItems, MaxArrayItems)
	}
	if hasMax && (maxItems < 1 || maxItems > MaxArrayItems) {
		return fmt.Errorf("field `%s` MaxItems(%d) must be between 1 and %d", name, maxItems, MaxArrayItems)
	}
	if hasMin && hasMax && minItems > maxItems {
		return fmt.Errorf("field `%s` MinItems(%d) cannot exceed MaxItems(%d)", name, minItems, maxItems)
	}
	return nil
}
