package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
)

// Field is a form field node discriminated by its JSON "type" field.
type Field interface {
	isField()
}

// Fields is a slice of Field nodes that dispatches on "type" when unmarshaled.
type Fields []Field

// UnmarshalJSONFrom decodes a JSON array of form field nodes by inspecting each node's "type".
func (fs *Fields) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "field", unmarshalField)
	if err != nil {
		return err
	}
	*fs = items
	return nil
}

func unmarshalField(raw jsontext.Value, opts json.Options) (Field, error) {
	typ, err := peekNodeType(raw, "field")
	if err != nil {
		return nil, err
	}
	switch typ {
	case "text":
		var v TextField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "textarea":
		var v TextareaField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "select":
		var v SelectField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "toggle":
		var v ToggleField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "number":
		var v NumberField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "money":
		var v MoneyField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "date":
		var v DateField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "datetime":
		var v DatetimeField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "multi_select":
		var v MultiSelectField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "checkbox_list":
		var v CheckboxListField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "radio":
		var v RadioField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "tags":
		var v TagsField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown field type %q", typ)
	}
}

// FieldSpan controls how many columns a field occupies in a two-column form.
type FieldSpan string

const (
	// FieldSpanFull stretches the field across the entire row of a two-column form.
	FieldSpanFull FieldSpan = "full"
)

// TextInputType selects the HTML input type of a TextField.
type TextInputType string

const (
	// TextInputText renders a plain text input.
	TextInputText TextInputType = "text"
	// TextInputEmail renders an email input.
	TextInputEmail TextInputType = "email"
	// TextInputTel renders a telephone number input.
	TextInputTel TextInputType = "tel"
	// TextInputURL renders a URL input.
	TextInputURL TextInputType = "url"
)

// TextField is a single-line text input field.
type TextField struct {
	Name        string        `json:"name"`
	Label       string        `json:"label"`
	Required    bool          `json:"required,omitzero"`
	Disabled    bool          `json:"disabled,omitzero"`
	Hint        string        `json:"hint,omitempty"`
	Placeholder string        `json:"placeholder,omitempty"`
	Span        FieldSpan     `json:"span,omitempty"`
	Default     Scalar        `json:"default,omitzero"`
	Input       TextInputType `json:"input,omitempty"`
	MaxLength   int           `json:"max_length,omitzero"`
	Mono        bool          `json:"mono,omitzero"`
	Suffix      string        `json:"suffix,omitempty"`
}

func (TextField) isField() {}

// MarshalJSONTo encodes TextField with "type": "text".
func (f TextField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TextField
	return marshalTagged(enc, "text", alias(f))
}

// UnmarshalJSONFrom decodes TextField and checks that "type" is "text".
func (f *TextField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TextField
	return unmarshalTagged(dec, "text", (*alias)(f))
}

// TextareaField is a multi-line text input field.
type TextareaField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
	MaxLength   int       `json:"max_length,omitzero"`
	Rows        int       `json:"rows,omitzero"`
}

func (TextareaField) isField() {}

// MarshalJSONTo encodes TextareaField with "type": "textarea".
func (f TextareaField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TextareaField
	return marshalTagged(enc, "textarea", alias(f))
}

// UnmarshalJSONFrom decodes TextareaField and checks that "type" is "textarea".
func (f *TextareaField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TextareaField
	return unmarshalTagged(dec, "textarea", (*alias)(f))
}

// SelectField selects one value from static choices or remote relationship options.
type SelectField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
	Options     []Choice  `json:"options,omitempty"`
	Searchable  bool      `json:"searchable,omitzero"`
}

func (SelectField) isField() {}

// MarshalJSONTo encodes SelectField with "type": "select".
func (f SelectField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias SelectField
	return marshalTagged(enc, "select", alias(f))
}

// UnmarshalJSONFrom decodes SelectField and checks that "type" is "select".
func (f *SelectField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias SelectField
	return unmarshalTagged(dec, "select", (*alias)(f))
}

// ToggleField is a boolean switch input field.
type ToggleField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
}

func (ToggleField) isField() {}

// MarshalJSONTo encodes ToggleField with "type": "toggle".
func (f ToggleField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias ToggleField
	return marshalTagged(enc, "toggle", alias(f))
}

// UnmarshalJSONFrom decodes ToggleField and checks that "type" is "toggle".
func (f *ToggleField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias ToggleField
	return unmarshalTagged(dec, "toggle", (*alias)(f))
}

// NumberField is a numeric input field with optional bounds, step, and unit suffix.
type NumberField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
	Min         *float64  `json:"min,omitempty"`
	Max         *float64  `json:"max,omitempty"`
	Step        *float64  `json:"step,omitempty"`
	Suffix      string    `json:"suffix,omitempty"`
}

func (NumberField) isField() {}

// MarshalJSONTo encodes NumberField with "type": "number".
func (f NumberField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias NumberField
	return marshalTagged(enc, "number", alias(f))
}

// UnmarshalJSONFrom decodes NumberField and checks that "type" is "number".
func (f *NumberField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias NumberField
	return unmarshalTagged(dec, "number", (*alias)(f))
}

// MoneyField is an integer minor-unit currency input field.
type MoneyField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
	Currency    string    `json:"currency"`
	Decimals    *int      `json:"decimals,omitempty"`
	Min         *int64    `json:"min,omitempty"`
	Max         *int64    `json:"max,omitempty"`
}

func (MoneyField) isField() {}

// MarshalJSONTo encodes MoneyField with "type": "money".
func (f MoneyField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias MoneyField
	return marshalTagged(enc, "money", alias(f))
}

// UnmarshalJSONFrom decodes MoneyField and checks that "type" is "money".
func (f *MoneyField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias MoneyField
	return unmarshalTagged(dec, "money", (*alias)(f))
}

// DateField is a calendar date input field exchanging YYYY-MM-DD values.
type DateField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
}

func (DateField) isField() {}

// MarshalJSONTo encodes DateField with "type": "date".
func (f DateField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias DateField
	return marshalTagged(enc, "date", alias(f))
}

// UnmarshalJSONFrom decodes DateField and checks that "type" is "date".
func (f *DateField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias DateField
	return unmarshalTagged(dec, "date", (*alias)(f))
}

// DatetimeField is a timestamp input field exchanging RFC 3339 values with offset.
type DatetimeField struct {
	Name        string    `json:"name"`
	Label       string    `json:"label"`
	Required    bool      `json:"required,omitzero"`
	Disabled    bool      `json:"disabled,omitzero"`
	Hint        string    `json:"hint,omitempty"`
	Placeholder string    `json:"placeholder,omitempty"`
	Span        FieldSpan `json:"span,omitempty"`
	Default     Scalar    `json:"default,omitzero"`
}

func (DatetimeField) isField() {}

// MarshalJSONTo encodes DatetimeField with "type": "datetime".
func (f DatetimeField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias DatetimeField
	return marshalTagged(enc, "datetime", alias(f))
}

// UnmarshalJSONFrom decodes DatetimeField and checks that "type" is "datetime".
func (f *DatetimeField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias DatetimeField
	return unmarshalTagged(dec, "datetime", (*alias)(f))
}

// MultiSelectField selects multiple values from static choices or remote relationship options.
type MultiSelectField struct {
	Name        string     `json:"name"`
	Label       string     `json:"label"`
	Required    bool       `json:"required,omitzero"`
	Disabled    bool       `json:"disabled,omitzero"`
	Hint        string     `json:"hint,omitempty"`
	Placeholder string     `json:"placeholder,omitempty"`
	Span        FieldSpan  `json:"span,omitempty"`
	Default     FieldValue `json:"default,omitzero"`
	Options     []Choice   `json:"options,omitempty"`
	Searchable  bool       `json:"searchable,omitzero"`
	MinItems    int        `json:"min_items,omitzero"`
	MaxItems    int        `json:"max_items,omitzero"`
}

func (MultiSelectField) isField() {}

// MarshalJSONTo encodes MultiSelectField with "type": "multi_select".
func (f MultiSelectField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias MultiSelectField
	return marshalTagged(enc, "multi_select", alias(f))
}

// UnmarshalJSONFrom decodes MultiSelectField and checks that "type" is "multi_select".
func (f *MultiSelectField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias MultiSelectField
	return unmarshalTagged(dec, "multi_select", (*alias)(f))
}

// CheckboxListField selects multiple values from a checklist with optional descriptions.
type CheckboxListField struct {
	Name           string                  `json:"name"`
	Label          string                  `json:"label"`
	Required       bool                    `json:"required,omitzero"`
	Disabled       bool                    `json:"disabled,omitzero"`
	Hint           string                  `json:"hint,omitempty"`
	Placeholder    string                  `json:"placeholder,omitempty"`
	Span           FieldSpan               `json:"span,omitempty"`
	Default        FieldValue              `json:"default,omitzero"`
	Options        []ChoiceWithDescription `json:"options"`
	Columns        int                     `json:"columns,omitzero"`
	BulkToggleable bool                    `json:"bulk_toggleable,omitzero"`
	MinItems       int                     `json:"min_items,omitzero"`
	MaxItems       int                     `json:"max_items,omitzero"`
}

func (CheckboxListField) isField() {}

// MarshalJSONTo encodes CheckboxListField with "type": "checkbox_list".
func (f CheckboxListField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias CheckboxListField
	return marshalTagged(enc, "checkbox_list", alias(f))
}

// UnmarshalJSONFrom decodes CheckboxListField and checks that "type" is "checkbox_list".
func (f *CheckboxListField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias CheckboxListField
	return unmarshalTagged(dec, "checkbox_list", (*alias)(f))
}

// RadioField selects one value from a radio list or radio cards.
type RadioField struct {
	Name        string                  `json:"name"`
	Label       string                  `json:"label"`
	Required    bool                    `json:"required,omitzero"`
	Disabled    bool                    `json:"disabled,omitzero"`
	Hint        string                  `json:"hint,omitempty"`
	Placeholder string                  `json:"placeholder,omitempty"`
	Span        FieldSpan               `json:"span,omitempty"`
	Default     Scalar                  `json:"default,omitzero"`
	Options     []ChoiceWithDescription `json:"options"`
	Cards       bool                    `json:"cards,omitzero"`
}

func (RadioField) isField() {}

// MarshalJSONTo encodes RadioField with "type": "radio".
func (f RadioField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias RadioField
	return marshalTagged(enc, "radio", alias(f))
}

// UnmarshalJSONFrom decodes RadioField and checks that "type" is "radio".
func (f *RadioField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias RadioField
	return unmarshalTagged(dec, "radio", (*alias)(f))
}

// TagsField enters free-text tags with optional suggestions.
type TagsField struct {
	Name         string     `json:"name"`
	Label        string     `json:"label"`
	Required     bool       `json:"required,omitzero"`
	Disabled     bool       `json:"disabled,omitzero"`
	Hint         string     `json:"hint,omitempty"`
	Placeholder  string     `json:"placeholder,omitempty"`
	Span         FieldSpan  `json:"span,omitempty"`
	Default      FieldValue `json:"default,omitzero"`
	Suggestions  []string   `json:"suggestions,omitempty"`
	MaxItems     int        `json:"max_items,omitzero"`
	MaxTagLength int        `json:"max_tag_length,omitzero"`
}

func (TagsField) isField() {}

// MarshalJSONTo encodes TagsField with "type": "tags".
func (f TagsField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias TagsField
	return marshalTagged(enc, "tags", alias(f))
}

// UnmarshalJSONFrom decodes TagsField and checks that "type" is "tags".
func (f *TagsField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias TagsField
	return unmarshalTagged(dec, "tags", (*alias)(f))
}

// Section groups related form fields, optionally placed in the narrow side column.
type Section struct {
	Title       string `json:"title,omitempty"`
	Description string `json:"description,omitempty"`
	Aside       bool   `json:"aside,omitzero"`
	Fields      Fields `json:"fields"`
}

// Form describes the layout and sections of a create or edit page.
type Form struct {
	Columns  int       `json:"columns,omitzero"`
	Sections []Section `json:"sections"`
}
