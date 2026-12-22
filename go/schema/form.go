package schema

import (
	"encoding/json/jsontext"
	json "encoding/json/v2"
	"fmt"
	"math"
	"strconv"
)

// SectionItem is one item inside Section.Items: either a Field or a Fieldset.
type SectionItem interface {
	isSectionItem()
}

// SectionItems is a slice of SectionItem nodes that dispatches on "type" when unmarshaled.
type SectionItems []SectionItem

// UnmarshalJSONFrom decodes a JSON array of form fields and fieldsets by inspecting each node's "type".
func (ss *SectionItems) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	items, err := unmarshalTaggedSlice(dec, "section item", unmarshalSectionItem)
	if err != nil {
		return err
	}
	*ss = items
	return nil
}

func unmarshalSectionItem(raw jsontext.Value, opts json.Options) (SectionItem, error) {
	typ, err := peekNodeType(raw, "section item")
	if err != nil {
		return nil, err
	}
	if typ == "fieldset" {
		var v Fieldset
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	}
	return unmarshalField(raw, opts)
}

// Field is a form field node discriminated by its JSON "type" field.
type Field interface {
	SectionItem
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
	case "file_upload":
		var v FileUploadField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "json":
		var v JSONField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	case "repeater":
		var v RepeaterField
		if err := json.Unmarshal(raw, &v, opts); err != nil {
			return nil, err
		}
		return v, nil
	default:
		return nil, fmt.Errorf("schema: unknown field type %q", typ)
	}
}

// FieldSpan controls how many columns a field occupies in a multi-column form ("full" or 1..4).
type FieldSpan string

const (
	// FieldSpanFull stretches the field across the entire row of a multi-column form.
	FieldSpanFull FieldSpan = "full"
	// FieldSpan1 spans one column of a multi-column form grid.
	FieldSpan1 FieldSpan = "1"
	// FieldSpan2 spans two columns of a multi-column form grid.
	FieldSpan2 FieldSpan = "2"
	// FieldSpan3 spans three columns of a multi-column form grid.
	FieldSpan3 FieldSpan = "3"
	// FieldSpan4 spans four columns of a multi-column form grid.
	FieldSpan4 FieldSpan = "4"
)

// IsZero reports whether the FieldSpan is unset.
func (s FieldSpan) IsZero() bool {
	return s == ""
}

// MarshalJSONTo encodes FieldSpan as "full" or an integer from 1 to 4.
func (s FieldSpan) MarshalJSONTo(enc *jsontext.Encoder) error {
	switch s {
	case FieldSpanFull:
		return enc.WriteToken(jsontext.String("full"))
	case FieldSpan1:
		return enc.WriteToken(jsontext.Int(1))
	case FieldSpan2:
		return enc.WriteToken(jsontext.Int(2))
	case FieldSpan3:
		return enc.WriteToken(jsontext.Int(3))
	case FieldSpan4:
		return enc.WriteToken(jsontext.Int(4))
	default:
		return fmt.Errorf("schema: invalid FieldSpan %q", s)
	}
}

// UnmarshalJSONFrom decodes FieldSpan from either "full" or an integer from 1 to 4.
func (s *FieldSpan) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	switch dec.PeekKind() {
	case '"':
		tok, err := dec.ReadToken()
		if err != nil {
			return err
		}
		if tok.String() != "full" {
			return fmt.Errorf("schema: invalid FieldSpan %q, want \"full\" or 1..4", tok.String())
		}
		*s = FieldSpanFull
		return nil
	case '0':
		raw, err := dec.ReadValue()
		if err != nil {
			return err
		}
		n, err := strconv.Atoi(string(raw))
		if err != nil || n < 1 || n > 4 {
			return fmt.Errorf("schema: invalid FieldSpan %s, want \"full\" or 1..4", raw)
		}
		*s = FieldSpan(strconv.Itoa(n))
		return nil
	default:
		raw, err := dec.ReadValue()
		if err != nil {
			return err
		}
		return fmt.Errorf("schema: invalid FieldSpan %s, want \"full\" or 1..4", raw)
	}
}

// ConditionOp selects how FieldCondition compares the target field's JSON value.
type ConditionOp string

const (
	// ConditionOpEq matches when the target value equals Value.
	ConditionOpEq ConditionOp = "eq"
	// ConditionOpNeq matches when the target value does not equal Value.
	ConditionOpNeq ConditionOp = "neq"
	// ConditionOpIn matches when the target value is in Values.
	ConditionOpIn ConditionOp = "in"
	// ConditionOpNotIn matches when the target value is not in Values.
	ConditionOpNotIn ConditionOp = "not_in"
	// ConditionOpFilled matches when the target value is non-null, non-empty string, and non-empty array.
	ConditionOpFilled ConditionOp = "filled"
	// ConditionOpBlank matches when the target value is null, empty string, or empty array.
	ConditionOpBlank ConditionOp = "blank"
)

// ConditionValue holds a single non-null JSON scalar compared by a FieldCondition:
// a string, number, or boolean. Numbers keep their exact JSON digits without float64 rounding.
// The zero ConditionValue is unset (omitted by omitzero) and fails to marshal when written directly.
type ConditionValue struct {
	raw string
}

// ConditionString returns a ConditionValue holding a JSON string.
func ConditionString(s string) ConditionValue {
	b, err := jsontext.AppendQuote(nil, s)
	if err != nil {
		return ConditionValue{raw: "\x00invalid-utf8"}
	}
	return ConditionValue{raw: string(b)}
}

// ConditionInt returns a ConditionValue holding an exact base-10 integer.
func ConditionInt(n int64) ConditionValue {
	return ConditionValue{raw: strconv.FormatInt(n, 10)}
}

// ConditionFloat returns a ConditionValue holding a finite floating-point number.
// Non-finite values (NaN, Inf) fail when marshaled to JSON.
func ConditionFloat(f float64) ConditionValue {
	if math.IsNaN(f) || math.IsInf(f, 0) {
		return ConditionValue{raw: strconv.FormatFloat(f, 'g', -1, 64)}
	}
	return ConditionValue{raw: string(jsontext.AppendFloat(nil, f, 64))}
}

// ConditionBool returns a ConditionValue holding a JSON boolean.
func ConditionBool(b bool) ConditionValue {
	if b {
		return ConditionValue{raw: "true"}
	}
	return ConditionValue{raw: "false"}
}

// IsZero reports whether the ConditionValue is unset.
func (v ConditionValue) IsZero() bool {
	return v.raw == ""
}

// Raw returns the raw JSON bytes of the ConditionValue, or nil when unset.
func (v ConditionValue) Raw() jsontext.Value {
	if v.raw == "" {
		return nil
	}
	return jsontext.Value(v.raw)
}

// Kind returns the JSON kind of the ConditionValue ('"', '0', 't', 'f', or 0 when unset).
func (v ConditionValue) Kind() jsontext.Kind {
	if v.raw == "" {
		return 0
	}
	return jsontext.Value(v.raw).Kind()
}

// MarshalJSONTo writes the ConditionValue to enc, failing if unset.
func (v ConditionValue) MarshalJSONTo(enc *jsontext.Encoder) error {
	if v.raw == "" {
		return fmt.Errorf("schema: ConditionValue is unset")
	}
	return enc.WriteValue(jsontext.Value(v.raw))
}

// UnmarshalJSONFrom reads one non-null JSON scalar (string, number, or boolean) from dec.
func (v *ConditionValue) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	val, err := dec.ReadValue()
	if err != nil {
		return err
	}
	switch val.Kind() {
	case 'f', 't', '"', '0':
		v.raw = string(val)
		return nil
	default:
		return fmt.Errorf("schema: ConditionValue must be a string, number, or boolean; got %v", val.Kind())
	}
}

// FieldCondition locks (disabled_when) or shows (visible_when) a form field when the target field's JSON value satisfies Op.
type FieldCondition struct {
	Field  string           `json:"field"`
	Op     ConditionOp      `json:"op"`
	Value  ConditionValue   `json:"value,omitzero"`
	Values []ConditionValue `json:"values,omitempty"`
}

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

// VNTextFormat selects a Vietnamese business or personal identifier format validated and normalized on the server (schema/v1 1.19).
type VNTextFormat string

const (
	// VNTextFormatTaxCode accepts 10/13-digit enterprise tax codes and 12-digit personal IDs.
	VNTextFormatTaxCode VNTextFormat = "tax_code"
	// VNTextFormatEnterpriseTaxCode accepts only 10/13-digit enterprise tax codes.
	VNTextFormatEnterpriseTaxCode VNTextFormat = "enterprise_tax_code"
	// VNTextFormatCCCD accepts 12-digit Vietnamese citizen identity numbers.
	VNTextFormatCCCD VNTextFormat = "cccd"
	// VNTextFormatPhone accepts Vietnamese mobile phone numbers.
	VNTextFormatPhone VNTextFormat = "phone"
	// VNTextFormatPhoneWithLandline accepts Vietnamese mobile and landline phone numbers.
	VNTextFormatPhoneWithLandline VNTextFormat = "phone_with_landline"
)

// TextField is a single-line text input field.
type TextField struct {
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Input               TextInputType   `json:"input,omitempty"`
	MaxLength           int             `json:"max_length,omitzero"`
	Mono                bool            `json:"mono,omitzero"`
	Suffix              string          `json:"suffix,omitempty"`
	VNFormat            VNTextFormat    `json:"vn_format,omitempty"`
	PhoneE164           bool            `json:"phone_e164,omitzero"`
	NoCharacterCount    bool            `json:"no_character_count,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (TextField) isField()       {}
func (TextField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	MaxLength           int             `json:"max_length,omitzero"`
	Rows                int             `json:"rows,omitzero"`
	NoCharacterCount    bool            `json:"no_character_count,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (TextareaField) isField()       {}
func (TextareaField) isSectionItem() {}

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

// SelectField selects one value from static choices, remote relationship options, or server-computed options.
type SelectField struct {
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Options             []Choice        `json:"options,omitempty"`
	Searchable          bool            `json:"searchable,omitzero"`
	OptionsFromServer   bool            `json:"options_from_server,omitzero"`
	DependsOn           []string        `json:"depends_on,omitempty"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (SelectField) isField()       {}
func (SelectField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (ToggleField) isField()       {}
func (ToggleField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Min                 *float64        `json:"min,omitempty"`
	Max                 *float64        `json:"max,omitempty"`
	Step                *float64        `json:"step,omitempty"`
	Suffix              string          `json:"suffix,omitempty"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (NumberField) isField()       {}
func (NumberField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Currency            string          `json:"currency"`
	Decimals            *int            `json:"decimals,omitempty"`
	Min                 *int64          `json:"min,omitempty"`
	Max                 *int64          `json:"max,omitempty"`
	InWords             bool            `json:"in_words,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (MoneyField) isField()       {}
func (MoneyField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Lunar               bool            `json:"lunar,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (DateField) isField()       {}
func (DateField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Lunar               bool            `json:"lunar,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (DatetimeField) isField()       {}
func (DatetimeField) isSectionItem() {}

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

// MultiSelectField selects multiple values from static choices, remote relationship options, or server-computed options.
type MultiSelectField struct {
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             FieldValue      `json:"default,omitzero"`
	Options             []Choice        `json:"options,omitempty"`
	Searchable          bool            `json:"searchable,omitzero"`
	MinItems            int             `json:"min_items,omitzero"`
	MaxItems            int             `json:"max_items,omitzero"`
	OptionsFromServer   bool            `json:"options_from_server,omitzero"`
	DependsOn           []string        `json:"depends_on,omitempty"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (MultiSelectField) isField()       {}
func (MultiSelectField) isSectionItem() {}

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
	Name                string                  `json:"name"`
	Label               string                  `json:"label"`
	Required            bool                    `json:"required,omitzero"`
	Disabled            bool                    `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition         `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition         `json:"visible_when,omitempty"`
	Hint                string                  `json:"hint,omitempty"`
	Placeholder         string                  `json:"placeholder,omitempty"`
	Span                FieldSpan               `json:"span,omitzero"`
	Default             FieldValue              `json:"default,omitzero"`
	Options             []ChoiceWithDescription `json:"options"`
	Columns             int                     `json:"columns,omitzero"`
	BulkToggleable      bool                    `json:"bulk_toggleable,omitzero"`
	MinItems            int                     `json:"min_items,omitzero"`
	MaxItems            int                     `json:"max_items,omitzero"`
	KeepOnCreateAnother bool                    `json:"keep_on_create_another,omitzero"`
}

func (CheckboxListField) isField()       {}
func (CheckboxListField) isSectionItem() {}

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
	Name                string                  `json:"name"`
	Label               string                  `json:"label"`
	Required            bool                    `json:"required,omitzero"`
	Disabled            bool                    `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition         `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition         `json:"visible_when,omitempty"`
	Hint                string                  `json:"hint,omitempty"`
	Placeholder         string                  `json:"placeholder,omitempty"`
	Span                FieldSpan               `json:"span,omitzero"`
	Default             Scalar                  `json:"default,omitzero"`
	Options             []ChoiceWithDescription `json:"options"`
	Cards               bool                    `json:"cards,omitzero"`
	Buttons             bool                    `json:"buttons,omitzero"`
	KeepOnCreateAnother bool                    `json:"keep_on_create_another,omitzero"`
}

func (RadioField) isField()       {}
func (RadioField) isSectionItem() {}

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
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             FieldValue      `json:"default,omitzero"`
	Suggestions         []string        `json:"suggestions,omitempty"`
	MaxItems            int             `json:"max_items,omitzero"`
	MaxTagLength        int             `json:"max_tag_length,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (TagsField) isField()       {}
func (TagsField) isSectionItem() {}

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

// FileUploadField uploads one or more files or images via private staging endpoints.
type FileUploadField struct {
	Name              string          `json:"name"`
	Label             string          `json:"label"`
	Required          bool            `json:"required,omitzero"`
	Disabled          bool            `json:"disabled,omitzero"`
	DisabledWhen      *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen       *FieldCondition `json:"visible_when,omitempty"`
	Hint              string          `json:"hint,omitempty"`
	Placeholder       string          `json:"placeholder,omitempty"`
	Span              FieldSpan       `json:"span,omitzero"`
	Default           FieldValue      `json:"default,omitzero"`
	Image             bool            `json:"image,omitzero"`
	Multiple          bool            `json:"multiple,omitzero"`
	MaxFiles          int             `json:"max_files,omitzero"`
	MaxKB             int             `json:"max_kb"`
	Accept            []string        `json:"accept"`
	NoConstraintsHint bool            `json:"no_constraints_hint,omitzero"`
}

func (FileUploadField) isField()       {}
func (FileUploadField) isSectionItem() {}

// MarshalJSONTo encodes FileUploadField with "type": "file_upload".
func (f FileUploadField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias FileUploadField
	return marshalTagged(enc, "file_upload", alias(f))
}

// UnmarshalJSONFrom decodes FileUploadField and checks that "type" is "file_upload".
func (f *FileUploadField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias FileUploadField
	return unmarshalTagged(dec, "file_upload", (*alias)(f))
}

// JSONField is a monospace JSON text input field exchanging JSON text strings.
type JSONField struct {
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Placeholder         string          `json:"placeholder,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             Scalar          `json:"default,omitzero"`
	Rows                int             `json:"rows,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (JSONField) isField()       {}
func (JSONField) isSectionItem() {}

// MarshalJSONTo encodes JSONField with "type": "json".
func (f JSONField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias JSONField
	return marshalTagged(enc, "json", alias(f))
}

// UnmarshalJSONFrom decodes JSONField and checks that "type" is "json".
func (f *JSONField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias JSONField
	return unmarshalTagged(dec, "json", (*alias)(f))
}

// RepeaterField is a repeatable list of structured sub-field items (up to 2 levels deep).
type RepeaterField struct {
	Name                string          `json:"name"`
	Label               string          `json:"label"`
	Required            bool            `json:"required,omitzero"`
	Disabled            bool            `json:"disabled,omitzero"`
	DisabledWhen        *FieldCondition `json:"disabled_when,omitempty"`
	VisibleWhen         *FieldCondition `json:"visible_when,omitempty"`
	Hint                string          `json:"hint,omitempty"`
	Span                FieldSpan       `json:"span,omitzero"`
	Default             []RepeaterItem  `json:"default,omitempty"`
	Fields              Fields          `json:"fields"`
	AddLabel            string          `json:"add_label,omitempty"`
	ItemKey             string          `json:"item_key,omitempty"`
	ItemLabel           string          `json:"item_label,omitempty"`
	LockField           string          `json:"lock_field,omitempty"`
	Reorderable         bool            `json:"reorderable,omitzero"`
	Collapsible         bool            `json:"collapsible,omitzero"`
	Cloneable           bool            `json:"cloneable,omitzero"`
	MinItems            *int            `json:"min_items,omitempty"`
	MaxItems            int             `json:"max_items,omitzero"`
	Columns             int             `json:"columns,omitzero"`
	KeepOnCreateAnother bool            `json:"keep_on_create_another,omitzero"`
}

func (RepeaterField) isField()       {}
func (RepeaterField) isSectionItem() {}

// MarshalJSONTo encodes RepeaterField with "type": "repeater".
func (f RepeaterField) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias RepeaterField
	return marshalTagged(enc, "repeater", alias(f))
}

// UnmarshalJSONFrom decodes RepeaterField and checks that "type" is "repeater".
func (f *RepeaterField) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias RepeaterField
	return unmarshalTagged(dec, "repeater", (*alias)(f))
}

// Fieldset is a lightweight titled group of fields inside a form section.
type Fieldset struct {
	Title   string `json:"title"`
	Columns int    `json:"columns,omitzero"`
	Fields  Fields `json:"fields"`
}

func (Fieldset) isSectionItem() {}

// MarshalJSONTo encodes Fieldset with "type": "fieldset".
func (f Fieldset) MarshalJSONTo(enc *jsontext.Encoder) error {
	type alias Fieldset
	return marshalTagged(enc, "fieldset", alias(f))
}

// UnmarshalJSONFrom decodes Fieldset and checks that "type" is "fieldset".
func (f *Fieldset) UnmarshalJSONFrom(dec *jsontext.Decoder) error {
	type alias Fieldset
	return unmarshalTagged(dec, "fieldset", (*alias)(f))
}

// Section groups related form fields, optionally placed in the narrow side column.
type Section struct {
	Title       string       `json:"title,omitempty"`
	Description string       `json:"description,omitempty"`
	Aside       bool         `json:"aside,omitzero"`
	Columns     int          `json:"columns,omitzero"`
	Fields      Fields       `json:"fields"`
	Items       SectionItems `json:"items,omitempty"`
}

// FormTab groups one or more form sections under a named tab.
type FormTab struct {
	ID       string    `json:"id"`
	Label    string    `json:"label"`
	Icon     Icon      `json:"icon,omitempty"`
	Sections []Section `json:"sections"`
}

// Form describes the layout and sections (or tabs) of a create or edit page.
type Form struct {
	Columns           int       `json:"columns,omitzero"`
	Sections          []Section `json:"sections"`
	Tabs              []FormTab `json:"tabs,omitempty"`
	CreateAnother     bool      `json:"create_another,omitzero"`
	NoUnsavedWarning  bool      `json:"no_unsaved_warning,omitzero"`
	NoFloatingSaveBar bool      `json:"no_floating_save_bar,omitzero"`
}
