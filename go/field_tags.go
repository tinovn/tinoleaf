package tinoleaf

import (
	"fmt"

	"github.com/tinovn/tinoleaf/go/schema"
)

// TagsInput is a free-text tag input field with optional clickable suggestions.
type TagsInput struct {
	fieldBase
	defaultVal      schema.FieldValue
	suggestions     []string
	maxItems        int
	hasMaxItems     bool
	maxTagLength    int
	hasMaxTagLength bool
}

// NewTagsInput returns a tags field bound to a JSON string-list model field pointer.
// It panics when field is nil.
func NewTagsInput[T StringListValue](field *T) *TagsInput {
	return buildTagsInput(newFieldBase(field))
}

// NewInputTags returns an untyped tags field for a custom action dialog or repeater sub-field.
func NewInputTags(name, label string) *TagsInput {
	return buildTagsInput(newInputFieldBase(name, label))
}

func buildTagsInput(base fieldBase) *TagsInput {
	f := &TagsInput{fieldBase: base}
	f.def.validate = func(name string) error {
		if err := checkItemBounds(name, 0, false, f.maxItems, f.hasMaxItems); err != nil {
			return err
		}
		if f.hasMaxTagLength && f.maxTagLength < 1 {
			return fmt.Errorf("tags `%s` MaxTagLength(%d) must be at least 1", name, f.maxTagLength)
		}
		return nil
	}
	f.def.build = func(n nodeName) schema.Field {
		var suggestions []string
		if len(f.suggestions) > 0 {
			suggestions = make([]string, len(f.suggestions))
			copy(suggestions, f.suggestions)
		}
		return schema.TagsField{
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
			Suggestions:         suggestions,
			MaxItems:            f.maxItems,
			MaxTagLength:        f.maxTagLength,
			KeepOnCreateAnother: f.def.keepOnCreateAnother,
		}
	}
	return f
}

// Label sets the label shown above the field. Default: derived from the column name.
func (f *TagsInput) Label(label string) *TagsInput {
	f.setLabel(label)
	return f
}

// Required marks the field as required in the form. The input type's validation rules still decide on the server.
func (f *TagsInput) Required() *TagsInput {
	f.setRequired()
	return f
}

// Disabled shows the field as read-only and non-editable.
func (f *TagsInput) Disabled() *TagsInput {
	f.setDisabled()
	return f
}

// DisabledWhen locks this field when cond holds on another field of the same form.
// On save, values submitted for a locked field are ignored by the server.
func (f *TagsInput) DisabledWhen(cond Condition) *TagsInput {
	f.setDisabledWhen(cond)
	return f
}

// VisibleWhen shows this field only when cond holds on another field in the same scope.
// On save, values submitted for a hidden field are ignored by the server.
func (f *TagsInput) VisibleWhen(cond Condition) *TagsInput {
	f.setVisibleWhen(cond)
	return f
}

// Hint sets the help text displayed under the field.
func (f *TagsInput) Hint(hint string) *TagsInput {
	f.setHint(hint)
	return f
}

// Placeholder sets the placeholder text shown in the tag text box.
func (f *TagsInput) Placeholder(placeholder string) *TagsInput {
	f.setPlaceholder(placeholder)
	return f
}

// ColumnSpanFull stretches the field across the entire row of a multi-column form.
func (f *TagsInput) ColumnSpanFull() *TagsInput {
	f.setColumnSpanFull()
	return f
}

// ColumnSpan stretches the field across n columns (1..4) of a multi-column form, section or fieldset.
func (f *TagsInput) ColumnSpan(n int) *TagsInput {
	f.setColumnSpan(n)
	return f
}

// Suggestions sets the clickable suggestion chips offered alongside free-text entry.
func (f *TagsInput) Suggestions(values ...string) *TagsInput {
	f.suggestions = make([]string, len(values))
	copy(f.suggestions, values)
	return f
}

// MaxItems sets the maximum number of tags (1..=100).
func (f *TagsInput) MaxItems(n int) *TagsInput {
	f.maxItems = n
	f.hasMaxItems = true
	return f
}

// MaxTagLength sets the maximum Unicode character length of each tag (>= 1).
func (f *TagsInput) MaxTagLength(n int) *TagsInput {
	f.maxTagLength = n
	f.hasMaxTagLength = true
	return f
}

// Default sets the initially selected tags on the create form.
func (f *TagsInput) Default(values ...string) *TagsInput {
	f.defaultVal = schema.Strings(values)
	return f
}

// KeepOnCreateAnother retains this field's current value when resetting the create form after "Save and add another".
func (f *TagsInput) KeepOnCreateAnother() *TagsInput {
	f.setKeepOnCreateAnother()
	return f
}
